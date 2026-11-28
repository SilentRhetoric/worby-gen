# Review requirements

Before a change is ready for review, review the app for:

- Code quality and maintainability.
- Accessibility, including keyboard navigation, focus, labels, contrast, and responsive layouts.
- Web standards and semantic HTML/SVG.
- Security, including untrusted saved data, exports, external resources, and dependencies.

Resolve findings within the change's scope. Run the relevant automated tests, `npm run build`, and `npm run format:check`, and verify affected interactions in a browser. Summarize the review and validation in the pull request, including any remaining limitations.
