#!/usr/bin/env bash
# ==============================================================================
# STUVIN B1.2 — Database Migration Rollback Runbook Tool
# Procedure to safely roll back an erroneous migration using verified restore points
# ==============================================================================

set -euo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}======================================================${NC}"
echo -e "${BLUE}  STUVIN Database Migration Rollback Tool             ${NC}"
echo -e "${BLUE}======================================================${NC}"

if [[ -z "${1:-}" ]]; then
  echo -e "${YELLOW}Usage: ./scripts/migration-rollback.sh <path_to_backup_file.sql.gz>${NC}"
  echo -e "\nAvailable Pre-Migration Backups in backups/pre-migration/:"
  ls -lh backups/pre-migration/*.sql.gz 2>/dev/null || echo "  (No local backup files found)"
  exit 1
fi

RESTORE_FILE="$1"
if [[ ! -f "$RESTORE_FILE" ]]; then
  echo -e "${RED}[ERROR] Backup file does not exist: $RESTORE_FILE${NC}"
  exit 1
fi

echo -e "${YELLOW}[WARNING] This will restore the database to: $RESTORE_FILE${NC}"
echo -e "${YELLOW}Are you sure you want to proceed? (Set CONFIRM_ROLLBACK=yes to execute)${NC}"

if [[ "${CONFIRM_ROLLBACK:-no}" != "yes" ]]; then
  echo -e "${RED}[ABORTED] Rollback not confirmed. Exiting.${NC}"
  exit 1
fi

echo -e "\n${BLUE}[1/2] Delegating verified restore (SHA-256 + single-transaction + RLS verify) to scripts/db-restore.sh...${NC}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ ! -x "${SCRIPT_DIR}/db-restore.sh" ]]; then
  echo -e "${RED}[ERROR] Required restore script missing or not executable: ${SCRIPT_DIR}/db-restore.sh${NC}" >&2
  exit 1
fi
if ! command -v gunzip &>/dev/null || ! command -v psql &>/dev/null; then
  echo -e "${RED}[ERROR] Both gunzip and psql are required to execute database rollback.${NC}" >&2
  exit 1
fi

"${SCRIPT_DIR}/db-restore.sh" "$RESTORE_FILE"

echo -e "\n${BLUE}[2/2] Re-verifying Prisma Client schema synchronization...${NC}"
pnpm --filter @stuvin/db prisma generate
echo -e "${GREEN}======================================================${NC}"
echo -e "${GREEN}  Rollback Complete & Verified!                       ${NC}"
echo -e "${GREEN}======================================================${NC}"
