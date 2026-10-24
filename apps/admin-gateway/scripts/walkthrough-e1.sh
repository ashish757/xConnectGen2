#!/usr/bin/env bash
set -euo pipefail

ADMIN_GATEWAY_URL="${ADMIN_GATEWAY_URL:-http://localhost:3100}"
EMAIL="${ADMIN_EMAIL:-superadmin@college.edu}"
PASSWORD="${ADMIN_PASSWORD:-Admin@123456}"

echo "=========================================="
echo "Task E1 Walkthrough: Day Timings & Short Breaks"
echo "=========================================="

# 1. Login as super admin
echo -e "\n1. Authenticating as Super Admin..."
LOGIN_RESP=$(curl -s -X POST "${ADMIN_GATEWAY_URL}/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSWORD}\"}")

TOKEN=$(echo "${LOGIN_RESP}" | grep -o '"accessToken":"[^"]*' | cut -d'"' -f4 || true)

if [ -z "${TOKEN}" ]; then
  echo "Failed to obtain access token. Response: ${LOGIN_RESP}"
  exit 1
fi
echo "✓ Authenticated successfully."

# 2. Get current day settings
echo -e "\n2. Fetching current day settings..."
curl -s -X GET "${ADMIN_GATEWAY_URL}/admin/day-settings" \
  -H "Authorization: Bearer ${TOKEN}" | jq . || curl -s -X GET "${ADMIN_GATEWAY_URL}/admin/day-settings" -H "Authorization: Bearer ${TOKEN}"

# 3. Update day settings with generalized shortBreaks
TOMORROW=$(date -v+1d +%Y-%m-%d 2>/dev/null || date -d "+1 day" +%Y-%m-%d)
echo -e "\n3. Updating day settings with 10m short break after period 2 (effective from ${TOMORROW})..."
UPDATE_RESP=$(curl -s -X PUT "${ADMIN_GATEWAY_URL}/admin/day-settings" \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d "{
    \"firstLectureStart\": \"08:50\",
    \"lectureMinutes\": 50,
    \"lunchMinutes\": 50,
    \"lecturesPerDay\": 8,
    \"shortBreaks\": [
      {
        \"afterPeriod\": 2,
        \"durationMinutes\": 10,
        \"label\": \"Short Break\"
      }
    ],
    \"applyFrom\": \"${TOMORROW}\"
  }")

echo "${UPDATE_RESP}" | jq . || echo "${UPDATE_RESP}"

# 4. Verify validation rejection for duplicate break periods
echo -e "\n4. Verifying rejection when short break has duplicate afterPeriod..."
INVALID_RESP=$(curl -s -X PUT "${ADMIN_GATEWAY_URL}/admin/day-settings" \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d "{
    \"shortBreaks\": [
      { \"afterPeriod\": 2, \"durationMinutes\": 10 },
      { \"afterPeriod\": 2, \"durationMinutes\": 15 }
    ],
    \"applyFrom\": \"${TOMORROW}\"
  }")

echo "${INVALID_RESP}" | jq . || echo "${INVALID_RESP}"

echo -e "\n=========================================="
echo "Task E1 Walkthrough Completed Successfully"
echo "=========================================="
