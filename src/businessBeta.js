import { useEffect, useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';

// Whether this person sees the Business upgrade. The list of allowed emails
// lives on the server (BUSINESS_BETA_EMAILS in functions/.env), never in the
// site's public files. Hidden until the server says yes. Local dev is open to
// everyone, because the test project has no server functions.
export function useBusinessAllowed(uid, needed = true) {
  const [allowedUid, setAllowedUid] = useState(null);
  useEffect(() => {
    if (import.meta.env.DEV || !uid || !needed) return;
    let live = true;
    httpsCallable(getFunctions(), 'businessBetaAccess')()
      .then(res => { if (live) setAllowedUid(res.data?.allowed === true ? uid : null); })
      .catch(e => console.warn('Business beta check failed:', e.code || e.message));
    return () => { live = false; };
  }, [uid, needed]);
  return import.meta.env.DEV || (!!uid && allowedUid === uid);
}
