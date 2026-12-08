"""Operational commands.

    python -m app.cli generate-keys          # print a new SECRET_KEY and DOCUMENT_ENCRYPTION_KEYS value
    python -m app.cli purge-documents        # apply the document retention policy now
    python -m app.cli rotate-document-keys   # re-wrap every document key with the first configured key
"""

import argparse
import secrets
import sys


def generate_keys() -> None:
    from cryptography.fernet import Fernet

    print(f"SECRET_KEY={secrets.token_urlsafe(64)}")
    print(f"DOCUMENT_ENCRYPTION_KEYS={Fernet.generate_key().decode()}")
    print("\nStore DOCUMENT_ENCRYPTION_KEYS safely: losing it makes every uploaded document unreadable.", file=sys.stderr)


def purge_documents() -> None:
    from app.db.session import SessionLocal
    from app.services.documents import purge_expired_documents

    with SessionLocal() as db:
        count = purge_expired_documents(db)
        db.commit()
    print(f"Purged {count} document(s)")


def rotate_document_keys() -> None:
    from sqlalchemy import select
    from sqlalchemy.orm.attributes import flag_modified

    from app.core.crypto import rewrap_key
    from app.db.session import SessionLocal
    from app.models import Document, Tenant, TenantApplication

    with SessionLocal() as db:
        documents = db.scalars(select(Document)).all()
        for document in documents:
            document.wrapped_key = rewrap_key(document.wrapped_key)
            if document.document_number:
                flag_modified(document, "document_number")  # re-encrypt with the new primary key
        for model in (Tenant, TenantApplication):
            for row in db.scalars(select(model).where(model.id_proof_number.is_not(None))):
                flag_modified(row, "id_proof_number")
        db.commit()
    print(f"Re-wrapped keys for {len(documents)} document(s). Old keys can now be removed from DOCUMENT_ENCRYPTION_KEYS.")


COMMANDS = {
    "generate-keys": generate_keys,
    "purge-documents": purge_documents,
    "rotate-document-keys": rotate_document_keys,
}


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    parser.add_argument("command", choices=sorted(COMMANDS))
    COMMANDS[parser.parse_args().command]()


if __name__ == "__main__":
    main()
