import { C } from '../theme';

/**
 * Action bar that stays pinned to the bottom of a scrolling modal.
 *
 * Put it as the last child of the modal's scrolling card. The card must have
 * NO bottom padding (e.g. `padding: '32px 32px 0'`); pass the card's side
 * padding as `pad` so the footer bleeds to the card edges and supplies the
 * bottom spacing itself.
 */
export default function ModalFooter({ children, pad = 32, style }) {
  return (
    <div style={{
      position: 'sticky', bottom: 0, zIndex: 2,
      background: '#fff', borderTop: `1px solid ${C.border}`,
      margin: `24px -${pad}px 0`, padding: `16px ${pad}px ${pad}px`,
      display: 'flex', gap: 10,
      ...style,
    }}>
      {children}
    </div>
  );
}
