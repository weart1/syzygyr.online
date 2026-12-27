#!/bin/bash
# Только смотрит, ничего не меняет.
echo "== Система"; . /etc/os-release; echo "$PRETTY_NAME"; free -h | sed -n 2p; df -h / | tail -1
echo "== Кто слушает порты"; ss -ltnpH | awk '{print $4, $6}' | sort -u
echo "== Сайты nginx"; ls /etc/nginx/sites-enabled /etc/nginx/conf.d 2>/dev/null || echo "nginx нет"
echo "== Docker"; docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null || echo "docker нет"
echo "== Что грузит процессор"; ps -eo pcpu,pmem,comm --sort=-pcpu | head -6
