#!/bin/bash
# Wrapper: MCP code2graph должен стартовать с cwd репозитория,
# иначе src/index.ts не находит конфиг и данные.
cd /root/.picoclaw/workspace/code2graph || exit 1
exec node packages/mcp/bin/code2graph-mcp.js
