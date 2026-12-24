# API Design

All endpoints are under `/api/v1`. Authentication uses bearer access tokens and HttpOnly refresh cookies. Documents are owner-isolated. Health endpoints report local configuration and database status without exposing secrets or making uncontrolled paid AI requests.
