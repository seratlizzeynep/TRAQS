#!/bin/sh
# Run by the nginx image before the server starts. A certificate put into ./certs (traqs.crt and
# traqs.key) is used as it is; without one a self-signed certificate is made once and kept there.
set -e
dir=/etc/nginx/certs
if [ -f "$dir/traqs.crt" ] && [ -f "$dir/traqs.key" ]; then exit 0; fi
mkdir -p "$dir"
openssl req -x509 -newkey rsa:2048 -nodes -days 825 \
  -keyout "$dir/traqs.key" -out "$dir/traqs.crt" -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
  -addext "extendedKeyUsage=serverAuth" 2>/dev/null
echo "Made a self-signed certificate for localhost in ./certs"
