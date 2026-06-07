from __future__ import annotations
from typing import Any
from datetime import datetime
from sqlmodel import SQLModel, Session
from database import engine
from models import ItemFields, ActionableFields


class ItemAccess[M: SQLModel, F: ItemFields]:
    store_model: type[M]
    fields_model: type[F]

    def _process_update_fields(self, fields: dict[str, Any], db_item: M) -> None:  # pyright: ignore[reportUnusedVariable]
        """Overridden in subclasses to handle specific steps that
        need to happen before applying updates"""
        pass

    def create(
        self,
        item_fields: F,
    ) -> M:
        item = self.store_model(**item_fields.model_dump())
        with Session(engine) as session:
            session.add(item)
            session.commit()
            session.refresh(item)
        return item

    def update(self, item_id: str, fields: F) -> M | None:
        with Session(engine) as session:
            db_item = session.get(self.store_model, item_id)
            if not db_item:
                return None

            patch_fields: dict = fields.model_dump(exclude_unset=True)
            patch_fields["updated_at"] = datetime.now()
            self._process_update_fields(patch_fields, db_item)
            db_item.sqlmodel_update(patch_fields)
            session.add(db_item)
            session.commit()
            session.refresh(db_item)
            return db_item


class ActionableAccess[M: SQLModel, F: ActionableFields](ItemAccess[M, F]):
    def mark_reviewed(self, item_id: str) -> M | None:
        patch_fields = self.fields_model(
            user_review_flag=False, last_user_review=datetime.now()
        )
        return self.update(item_id, patch_fields)

    def flag_for_review(self, task_id: str, user_review_text: str) -> M | None:
        patch_fields = self.fields_model(
            user_review_flag=True, user_review_text=user_review_text
        )
        return self.update(task_id, patch_fields)
