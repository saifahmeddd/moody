#!/usr/bin/env bash

mkdir -p reports

npm run test:coverage
frontend_status=$?

(cd backend && python -m pytest --junitxml=../reports/junit-backend.xml --cov=app --cov-branch --cov-report=json:../reports/coverage-backend.json --cov-report=term)
backend_status=$?

npm run test:report
report_status=$?

if [ "$frontend_status" -ne 0 ] || [ "$backend_status" -ne 0 ] || [ "$report_status" -ne 0 ]; then
  exit 1
fi
