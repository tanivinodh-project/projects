# Lovable instruction: map extension evidence into the dashboard

Update the capture pipeline without changing the public extension schema.

When `capture_evidence.resume_filename` or `capture_evidence.cover_letter_filename` is present:

1. Find the existing resume/cover-letter columns or relationships used by the application details page.
2. Store the filenames in those existing fields. Do not create duplicate columns if equivalent fields already exist.
3. Continue retaining the complete `capture_evidence` object.
4. Display the filenames in the application detail sidebar.
5. Add an application event noting the uploaded document names when present.
6. Never store application-question answers from the browser extension.

Also display these evidence values in an “Application capture” section:

- ATS provider
- source/referrer
- submission confirmation
- application progress
- visible question labels
- extension version
