import { createPortal } from 'react-dom';

/**
 * What the printer gets. The copy sits outside the app's layout, hidden on
 * screen, so printing can hide everything else on the page. (Hiding the page
 * and then showing one part of it doesn't work: a part inside something hidden
 * stays hidden, and the page prints blank.)
 *
 * Put it next to the button that calls window.print().
 */
export default function PrintCopy({ children }) {
  return createPortal(
    <div className="print-copy">
      <style>{`
        .print-copy { display: none; }
        @media print {
          body > *:not(.print-copy) { display: none !important; }
          html, body { background: #fff !important; height: auto !important; overflow: visible !important; position: static !important; }
          /* If a summary is opened over another printable view, print the one on top */
          .print-copy:has(~ .print-copy) { display: none !important; }
          .print-copy { display: block; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        }
      `}</style>
      {children}
    </div>, document.body);
}

// Letters print as plain text. A text box would cut off anything past its edge.
export function PrintText({ children }) {
  return <div style={{ fontFamily: 'Georgia, serif', fontSize: 14, lineHeight: 1.8, color: '#26201a', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{children}</div>;
}
