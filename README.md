# Signal Chrome Extension v1.7

This version separates detection from application capture.

- Opening a job page only detects and stores job details locally.
- Nothing is written to the Signal tracker before applying.
- Clicking the final submit button stores a pending local snapshot.
- Signal sends the application only after the ATS displays a submission-confirmation signal.
- The confirmed request uses the original job URL and job ID so an older accidental pre-capture can be updated rather than duplicated.

After loading this version, refresh any job tabs that were already open.
