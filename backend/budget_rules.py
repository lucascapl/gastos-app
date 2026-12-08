"""Selection shared by budget consumption and transaction detail metadata."""

from sqlalchemy import func

from .models import Person, Transaction, TxType


def budget_transaction_filters(user_id, username):
    """Requires a Person join; category and period are selected by the caller."""
    return (
        Transaction.user_id == user_id,
        Transaction.is_projected.is_(False),
        Transaction.is_deleted.is_(False),
        Transaction.tx_type == TxType.normal,
        Person.user_id == user_id,
        func.lower(func.trim(Person.name)) == str(username or "").strip().lower(),
    )
