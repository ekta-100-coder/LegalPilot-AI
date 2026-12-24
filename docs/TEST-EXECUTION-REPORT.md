# Test Execution Report

| Test ID | Description | Expected result | Actual result | Status |
|---|---|---|---|---|
| BE-001 | Password hashing and verification | Hash differs from plaintext and verifies only correctly | Passed | Implemented and tested |
| BE-002 | Refresh-token hashing | Equivalent tokens produce the same hash; different tokens differ | Passed | Implemented and tested |
| BE-003 | Text PDF extraction | Text and page count are returned | Passed | Implemented and tested |
| BE-004 | Empty/scanned PDF handling | Unsupported PDF produces a safe error | Passed | Implemented and tested |
| BE-005 | Embedding configuration | Expected dimension remains configurable | Passed; no live API call | Implemented and tested |
| FE-001 | Planned-module placeholder | Route content is clearly labelled and not operational | Passed | Implemented and tested |
| SYS-001 | Backend startup and health response | API starts and returns JSON health | Passed on port 8000 | Implemented and tested |
| DB-001 | PostgreSQL migration | pgvector and foundation tables are created | Not executed; PostgreSQL unavailable | Blocked / pending validation |
| AI-001 | Gemini generation connectivity | Configured provider connects to configured model | Not executed; credentials/model unavailable | Blocked / pending validation |
| AI-002 | Gemini embedding connectivity/dimension | Actual vector dimension matches configuration | Not executed; credentials/model unavailable | Blocked / pending validation |
