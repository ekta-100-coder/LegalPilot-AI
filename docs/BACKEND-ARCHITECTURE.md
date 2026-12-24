# Backend Architecture

Routes are thin HTTP boundaries. Services own application logic, repositories own database queries, models represent persistence, and schemas define API contracts. Security and storage adapters are isolated infrastructure. PDF extraction uses PyMuPDF and is intentionally limited to text-bearing PDFs.
