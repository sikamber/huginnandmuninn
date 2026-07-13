from __future__ import annotations
from typing import Any, ClassVar, cast, Literal
from datetime import datetime
from sqlalchemy import SQLColumnExpression
from sqlmodel import SQLModel, Session, select, col
from database import engine
from models import ItemFields, ActionableFields
from models.base_models import StatusType


class ItemAccess[M: ItemFields, F: ItemFields]:
    db_model: type[M]
    fields_model: type[F]
    default_filters: ClassVar[tuple[SQLColumnExpression[bool], ...]] = ()

    def __init_subclass__(cls, abstract=False, **kwargs):
        super().__init_subclass__(**kwargs)
        if not abstract and not (
            hasattr(cls, "db_model") and hasattr(cls, "fields_model")
        ):
            raise TypeError(
                f"{cls.__name__} must define 'db_model' and 'fields_model' class attributes"
            )

    @classmethod
    def get(cls, id: str) -> M | None:
        with Session(engine) as session:
            item = session.get(cls.db_model, id)
        return item

    @classmethod
    def list(cls, *filters: SQLColumnExpression[bool]) -> list[M]:
        with Session(engine) as session:
            statement = select(cls.db_model)
            all_filters = [*cls.default_filters, *filters]
            for f in all_filters:
                statement = statement.where(f)
            return cast(list[M], list(session.exec(statement).all()))

    @classmethod
    def list_by_id(cls, *args, **kwargs) -> dict[str, M]:
        return {
            item.id: item for item in cls.list(*args, **kwargs) if item.id is not None
        }

    @classmethod
    def _process_update_fields(cls, fields: dict[str, Any], db_item: M) -> None:
        """Overridden in subclasses to handle specific steps that
        need to happen before applying updates"""
        pass

    @classmethod
    def create(
        cls,
        item_fields: F,
    ) -> M:
        item = cls.db_model(**item_fields.model_dump())
        with Session(engine) as session:
            session.add(item)
            session.commit()
            session.refresh(item)
        return item

    @classmethod
    def update(cls, item_id: str, fields: F) -> M | None:
        with Session(engine) as session:
            db_item = session.get(cls.db_model, item_id)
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


class ActionableAccess[M: ActionableFields, F: ActionableFields](
    ItemAccess[M, F], abstract=True
):
    @classmethod
    def update(cls, item_id: str, fields: F) -> M | None:
        result = super().update(item_id, fields)
        if result and result.status in ("done", "evaluated"):
            # Post-commit so rewards are only granted once the status change
            # has actually been persisted. Idempotent: granted rewards are
            # stamped and never applied twice.
            from dataaccess.gamification_access import RewardAccess

            RewardAccess.grant_for_target(item_id)
        return result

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

    @classmethod
    def list(
        cls,
        *filters: SQLColumnExpression[bool],
        status: StatusType
        | Literal["finished", "unfinished"]
        | list[StatusType]
        | None = None,
        notstatus: StatusType | None = None,
    ) -> list[M]:
        if status == "finished":
            status = ["done", "evaluated"]
        if status == "unfinished":
            status = ["active", "available", "tracked"]
        if isinstance(status, str):
            filters = (*filters, (col(cls.db_model.status) == status))
        if isinstance(status, list):
            filters = (*filters, col(cls.db_model.status).in_(status))
        if notstatus is not None:
            filters = (*filters, col(cls.db_model.status) != notstatus)
        return super().list(*filters)

    @classmethod
    def list_for_user_review(cls):
        return cls.list(
            (col(cls.db_model.user_review_flag).is_(True)),
            status=["available", "active"],
        )
