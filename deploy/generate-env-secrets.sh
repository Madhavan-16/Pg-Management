#!/bin/sh
# Print fresh secrets for .env. Needs only openssl.
#   ./deploy/generate-env-secrets.sh >> .env    (then remove the placeholder lines from .env)
set -eu

# A Fernet key is 32 random bytes in URL-safe base64.
fernet_key() { openssl rand -base64 32 | tr '+/' '-_'; }
password() { openssl rand -base64 24 | tr -d '/+=' ; }

echo "SECRET_KEY=$(openssl rand -base64 64 | tr -d '\n/+=')"
echo "DOCUMENT_ENCRYPTION_KEYS=$(fernet_key)"
echo "POSTGRES_PASSWORD=$(password)"
echo "FIRST_ADMIN_PASSWORD=$(password)A1"
echo "Keep a copy of DOCUMENT_ENCRYPTION_KEYS outside this server; without it uploaded documents cannot be decrypted." >&2
