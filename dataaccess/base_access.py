from __future__ import annotations
from typing import Any, ClassVar, cast
from datetime import datetime
from sqlalchemy import SQLColumnExpression
from sqlmodel import SQLModel, Session, select
from database import engine
from models import ItemFields, ActionableFields


class ItemAccess[M: SQLModel, F: ItemFields]:
    store_model: type[M]
    fields_model: type[F]
    default_filters: ClassVar[tuple[SQLColumnExpression[bool], ...]] = ()

    def __init_subclass__(cls, abstract=False, **kwargs):
        super().__init_subclass__(**kwargs)
        if not abstract and not (
            hasattr(cls, "store_model") and hasattr(cls, "fields_model")
        ):
            raise TypeError(
                f"{cls.__name__} must define 'store_model' and 'fields_model' class attributes"
            )

    @classmethod
    def list(cls, *filters: SQLColumnExpression[bool]) -> list[M]:
        with Session(engine) as session:
            statement = select(cls.store_model)
            all_filters = [*cls.default_filters, *filters]
            for f in all_filters:
                statement = statement.where(f)
            return cast(list[M], list(session.exec(statement).all()))

    @classmethod
    def _process_update_fields(cls, fields: dict[str, Any], db_item: M) -> None:  # pyright: ignore[reportUnusedVariable]
        """Overridden in subclasses to handle specific steps that
        need to happen before applying updates"""
        pass

    @classmethod
    def create(
        cls,
        item_fields: F,
    ) -> M:
        item = cls.store_model(**item_fields.model_dump())
        with Session(engine) as session:
            session.add(item)
            session.commit()
            session.refresh(item)
        return item

    @classmethod
    def update(cls, item_id: str, fields: F) -> M | None:
        with Session(engine) as session:
            db_item = session.get(cls.store_model, item_id)
            if not db_item:
                return None

            patch_fields: dict = fields.model_dump(exclude_unset=True)
            patch_fields["updated_at"] = datetime.now()
            cls._process_update_fields(patch_fields, db_item)
            db_item.sqlmodel_update(patch_fields)
            session.add(db_item)
            session.commit()
            session.refresh(db_item)
            return db_item


class ActionableAccess[M: SQLModel, F: ActionableFields](
    ItemAccess[M, F], abstract=True
):
    @classmethod
    def mark_reviewed(cls, item_id: str) -> M | None:
        patch_fields = cls.fields_model(
            user_review_flag=False, last_user_review=datetime.now()
        )
        return cls.update(item_id, patch_fields)

    @classmethod
    def flag_for_review(cls, task_id: str, user_review_text: str) -> M | None:
        patch_fields = cls.fields_model(
            user_review_flag=True, user_review_text=user_review_text
        )
        return cls.update(task_id, patch_fields)
