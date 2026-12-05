import DOMPurify from 'dompurify';

const sanitizeHtml = (html: string) =>
  DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['iframe', 'object', 'embed', 'form'],
    ADD_ATTR: ['target'],
  });

export default sanitizeHtml;
