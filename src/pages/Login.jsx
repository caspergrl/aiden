import { TermsCheckbox } from '../Agreements';
import { termsFields } from '../consent';
import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendPasswordResetEmail, sendEmailVerification,
} from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../firebase';
import PasswordInput from '../components/PasswordInput';
import { useAuth, DISABLED_NOTE } from '../App';
import { pendo } from '../pendo';
import { serif, sans } from '../theme';
import { sendBrandedVerification } from '../sendVerification';
import { completeProfileOnServer } from '../profileRepair';
import { useFieldErrors, FieldError, errBorder, requiredError, emailError, firstError } from '../validation';

// Which field each auth error belongs under
const ERR_FIELD = {
  'auth/user-not-found':       'email',
  'auth/email-already-in-use': 'email',
  'auth/invalid-email':        'email',
  'auth/wrong-password':       'password',
  'auth/weak-password':        'password',
  'auth/invalid-credential':   'password',
};

const DISABLED_MSG = 'This account has been disabled. If you think this is a mistake, please contact us.';
const ERR = {
  'auth/user-not-found':      'No account found with that email.',
  'auth/wrong-password':      'Incorrect password.',
  'auth/email-already-in-use':'An account with this email already exists.',
  'auth/weak-password':       'Please choose a stronger password.',
  'auth/invalid-email':       'Please enter a valid email address.',
  'auth/invalid-credential':  'Incorrect email or password.',
  'auth/user-disabled':       DISABLED_MSG,
};

const inputStyle = {
  width: '100%', background: '#f7f7f7', border: '1px solid #dddddd',
  borderRadius: 10, padding: '13px 16px', fontSize: 15, color: '#26201a',
  outline: 'none', boxSizing: 'border-box', fontFamily: sans,
};
const labelStyle = {
  display: 'block', fontSize: 13, fontWeight: 500, color: '#8a7d76',
  marginBottom: 6, fontFamily: sans,
};

export default function Login() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [mode, setMode]           = useState(params.get('mode') === 'signup' ? 'signup' : 'signin');
  const [email, setEmail]         = useState('');
  const [password, setPassword]   = useState('');
  const [name, setName]           = useState('');
  const [agreed, setAgreed]       = useState(false);
  const [loading, setLoading]     = useState(false);
  // Set when the app signed someone out because their account was disabled
  const [error, setError]         = useState(() => {
    try { return sessionStorage.getItem(DISABLED_NOTE) ? DISABLED_MSG : ''; } catch { return ''; }
  });
  useEffect(() => { try { sessionStorage.removeItem(DISABLED_NOTE); } catch { /* storage blocked */ } }, []);
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => { if (user) navigate('/home', { replace: true }); }, [user]);

  // Errors from Firebase that belong under a specific field
  const [serverErr, setServerErr] = useState({ field: null, msg: '' });
  const srv = f => (serverErr.field === f ? serverErr.msg : '');
  const pwMeetsRules = password.length >= 8 && /[A-Z]/.test(password) && /[0-9]/.test(password);
  const { errors, check, reset: resetErrors } = useFieldErrors(sub => ({
    email:    firstError(requiredError(email, 'Email', sub), emailError(email, sub), srv('email')),
    password: mode === 'forgot' ? '' : firstError(
      requiredError(password, 'Password', sub),
      mode === 'signup' && sub && password && !pwMeetsRules ? 'Password doesn\'t meet the requirements below' : '',
      srv('password'),
    ),
    terms: mode === 'signup' && sub && !agreed ? 'Please agree to the terms to create an account' : '',
  }));
  function showAuthError(code) {
    const msg = ERR[code] || 'Something went wrong. Please try again.';
    if (ERR_FIELD[code]) setServerErr({ field: ERR_FIELD[code], msg });
    else setError(msg);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading) return;
    setServerErr({ field: null, msg: '' });
    if (!check()) return;
    setLoading(true); setError('');
    try {
      if (mode === 'signin') {
        const { user: u } = await signInWithEmailAndPassword(auth, email.trim(), password);
        pendo.track('user_signed_in', { uid: u.uid, method: 'email_password' });
      } else {
        const { user: u } = await createUserWithEmailAndPassword(auth, email.trim(), password);
        // Track as soon as the account exists: the profile and email steps that
        // follow can fail on their own without undoing the sign-up
        pendo.track('user_signed_up', {
          uid: u.uid,
          signup_method: 'email_password',
          has_name: !!name.trim(),
          entry_point: params.get('mode') === 'signup' ? 'signup_link' : 'in_page_toggle',
        });
        // Save the profile BEFORE sending the email. The email function writes to
        // the same document, and the security rules only let role/status be set
        // when the document is created, so the other order is rejected.
        // A failure in either step must not stop the other.
        try {
          await setDoc(doc(db, 'users', u.uid), {
            uid: u.uid, email: u.email, name: name.trim() || '',
            role: 'user', status: 'active', createdAt: serverTimestamp(), ...termsFields(),
          });
        } catch (perr) {
          // Refused if the document already exists (the app's sign-in check may
          // have created it a moment earlier) or on a network error. The server
          // fills in what's missing, including the name, without overwriting.
          console.warn('Saving the new profile failed, completing it on the server:', perr?.code);
          try {
            await completeProfileOnServer(name.trim());
          } catch (cerr) {
            console.error('Completing the new profile failed:', cerr?.code, cerr?.message);
          }
        }
        // If sending fails, the account still exists and the verify screen lets
        // them resend.
        try {
          await sendBrandedVerification(u);
        } catch (verr) {
          console.error('Verification email failed:', verr?.code, verr?.message);
        }
      }
      navigate('/home');
    } catch (e) {
      pendo.track('auth_failed', {
        mode, // 'signin' | 'signup'
        error_code: e.code || 'unknown',
        is_mapped_error: !!ERR[e.code],
      });
      showAuthError(e.code);
    }
    setLoading(false);
  }

  async function handleForgot(e) {
    e.preventDefault();
    setServerErr({ field: null, msg: '' });
    if (!check()) return;
    setLoading(true); setError('');
    try {
      await sendPasswordResetEmail(auth, email.trim());
      pendo.track('password_reset_requested', { source: 'login_forgot_password' });
    } catch (e) {
      // Treat user-not-found the same as success to prevent email enumeration
      if (e.code !== 'auth/user-not-found') {
        pendo.track('auth_failed', {
          mode, // 'forgot'
          error_code: e.code || 'unknown',
          is_mapped_error: !!ERR[e.code],
        });
        showAuthError(e.code);
        setLoading(false);
        return;
      }
    }
    setResetSent(true);
    setLoading(false);
  }

  const switchMode = (m) => { setMode(m); setError(''); setResetSent(false); setServerErr({ field: null, msg: '' }); resetErrors(); };

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(160deg, #fdf6f5 0%, #ffffff 60%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 24px 48px', fontFamily: sans }}>

      {/* Logo */}
      <Link to="/" style={{ textDecoration: 'none', textAlign: 'center', marginBottom: 48 }}>
        <svg width="138" height="61" viewBox="0 0 138 61" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M8.704 60.48C6.05867 60.48 3.94667 59.52 2.368 57.6C0.789333 55.68 0 53.1627 0 50.048C0 46.6347 0.789333 43.4133 2.368 40.384C3.94667 37.312 6.03733 34.8587 8.64 33.024C11.2853 31.1467 14.08 30.208 17.024 30.208C17.9627 30.208 18.5813 30.4 18.88 30.784C19.2213 31.1253 19.4987 31.7653 19.712 32.704C20.608 32.5333 21.5467 32.448 22.528 32.448C24.6187 32.448 25.664 33.1947 25.664 34.688C25.664 35.584 25.344 37.7173 24.704 41.088C23.7227 45.9947 23.232 49.408 23.232 51.328C23.232 51.968 23.3813 52.48 23.68 52.864C24.0213 53.248 24.448 53.44 24.96 53.44C25.7707 53.44 26.752 52.928 27.904 51.904C29.056 50.8373 30.6133 49.1307 32.576 46.784C33.088 46.1867 33.664 45.888 34.304 45.888C34.8587 45.888 35.2853 46.144 35.584 46.656C35.9253 47.168 36.096 47.872 36.096 48.768C36.096 50.4747 35.6907 51.7973 34.88 52.736C33.1307 54.912 31.2747 56.7467 29.312 58.24C27.3493 59.7333 25.4507 60.48 23.616 60.48C22.208 60.48 20.9067 60.0107 19.712 59.072C18.56 58.0907 17.6853 56.768 17.088 55.104C14.8693 58.688 12.0747 60.48 8.704 60.48ZM11.008 54.016C11.9467 54.016 12.8427 53.4613 13.696 52.352C14.5493 51.2427 15.168 49.7707 15.552 47.936L17.92 36.16C16.128 36.2027 14.464 36.8853 12.928 38.208C11.4347 39.488 10.24 41.1947 9.344 43.328C8.448 45.4613 8 47.7227 8 50.112C8 51.4347 8.256 52.416 8.768 53.056C9.32267 53.696 10.0693 54.016 11.008 54.016Z" fill="#D29C9C"/>
          <path d="M38.7665 60.48C35.9932 60.48 33.9665 59.4987 32.6865 57.536C31.4492 55.5733 30.8305 52.9707 30.8305 49.728C30.8305 47.808 31.0652 45.3547 31.5345 42.368C32.0465 39.3387 32.6865 36.5227 33.4545 33.92C33.8385 32.5547 34.3505 31.616 34.9905 31.104C35.6305 30.592 36.6545 30.336 38.0625 30.336C40.2385 30.336 41.3265 31.0613 41.3265 32.512C41.3265 33.5787 40.9212 36.0533 40.1105 39.936C39.0865 44.6293 38.5745 47.808 38.5745 49.472C38.5745 50.752 38.7452 51.7333 39.0865 52.416C39.4278 53.0987 40.0038 53.44 40.8145 53.44C41.5825 53.44 42.5425 52.9067 43.6945 51.84C44.8465 50.7733 46.3825 49.088 48.3025 46.784C48.8145 46.1867 49.3905 45.888 50.0305 45.888C50.5852 45.888 51.0118 46.144 51.3105 46.656C51.6518 47.168 51.8225 47.872 51.8225 48.768C51.8225 50.4747 51.4172 51.7973 50.6065 52.736C46.3825 57.8987 42.4358 60.48 38.7665 60.48Z" fill="#D29C9C"/>
          <path d="M82.6321 47.9927C83.3784 47.5656 85.036 46.9779 86.1701 46.9779C86.9484 46.9779 88.5905 47.7111 88.4597 48.7166C88.329 49.7221 86.6386 50.9013 85.828 51.84C84.0786 53.9733 79.9032 56.704 77.8125 58.24C75.7218 59.7333 73.6525 60.48 71.6045 60.48C68.3618 60.48 65.8872 58.5813 64.1805 54.784C62.3885 57.0453 60.8098 58.56 59.4445 59.328C58.1218 60.096 56.5645 60.48 54.7725 60.48C52.1698 60.48 50.0152 59.52 48.3085 57.6C46.6445 55.6373 45.8125 53.0987 45.8125 49.984C45.8125 46.5707 46.5378 43.4133 47.9885 40.512C49.4392 37.568 51.4232 35.1787 53.9405 33.344C56.5005 31.4667 59.3592 30.3573 62.5165 30.016C63.3272 21.7387 64.8632 14.6773 67.1245 8.832C69.4285 2.944 72.4365 0 76.1485 0C77.9832 0 79.4978 0.832001 80.6925 2.496C81.9298 4.16 82.5485 6.67733 82.5485 10.048C82.5485 14.8267 81.3752 20.416 79.0285 26.816C76.6818 33.216 73.5458 39.7867 69.6205 46.528C69.7912 49.0027 70.1538 50.7733 70.7085 51.84C71.3058 52.9067 72.0525 53.44 72.9485 53.44C74.1005 53.44 75.2267 53.3782 76.4214 52.3542C77.7654 51.6281 79.8015 49.8896 80.478 49.4016C81.1545 48.9137 81.8857 48.4197 82.6321 47.9927ZM75.4445 6.272C74.6338 6.272 73.8232 7.72267 73.0125 10.624C72.2018 13.4827 71.4978 17.2373 70.9005 21.888C70.3458 26.5387 69.9405 31.4027 69.6845 36.48C74.4632 26.0693 76.8525 17.7067 76.8525 11.392C76.8525 9.77067 76.7032 8.512 76.4045 7.616C76.1485 6.72 75.8285 6.272 75.4445 6.272ZM57.0125 54.016C57.8232 54.016 58.6338 53.696 59.4445 53.056C60.2552 52.3733 61.2792 51.136 62.5165 49.344C62.0898 47.04 61.8765 44.4587 61.8765 41.6C61.8765 40.576 61.9192 38.912 62.0045 36.608C59.6578 37.3333 57.6952 38.912 56.1165 41.344C54.5805 43.7333 53.8125 46.4 53.8125 49.344C53.8125 52.4587 54.8792 54.016 57.0125 54.016Z" fill="url(#lg2)"/>
          <path d="M108.126 45.888C108.681 45.888 109.107 46.144 109.406 46.656C109.747 47.168 109.918 47.872 109.918 48.768C109.918 50.4747 109.513 51.7973 108.702 52.736C107.123 54.656 104.883 56.4267 101.982 58.048C99.1233 59.6693 96.0513 60.48 92.766 60.48C88.286 60.48 84.8087 59.264 82.334 56.832C79.8593 54.4 78.622 51.072 78.622 46.848C78.622 43.904 79.2407 41.1733 80.478 38.656C81.7153 36.096 83.422 34.0693 85.598 32.576C87.8167 31.0827 90.3127 30.336 93.086 30.336C95.5607 30.336 97.5447 31.0827 99.038 32.576C100.531 34.0267 101.278 36.0107 101.278 38.528C101.278 41.472 100.211 44.0107 98.078 46.144C95.9873 48.2347 92.4247 49.8987 87.39 51.136C88.4567 53.0987 90.4833 54.08 93.47 54.08C95.39 54.08 97.566 53.4187 99.998 52.096C102.473 50.7307 104.606 48.96 106.398 46.784C106.91 46.1867 107.486 45.888 108.126 45.888ZM91.998 36.608C90.4193 36.608 89.0753 37.5253 87.966 39.36C86.8993 41.1947 86.366 43.4133 86.366 46.016V46.144C88.8833 45.5467 90.8673 44.6507 92.318 43.456C93.7687 42.2613 94.494 40.8747 94.494 39.296C94.494 38.4853 94.2593 37.8453 93.79 37.376C93.3633 36.864 92.766 36.608 91.998 36.608Z" fill="#D29C9C"/>
          <path d="M109.251 60.48C107.63 60.48 106.478 59.6267 105.795 57.92C105.155 56.2133 104.835 53.4827 104.835 49.728C104.835 44.1813 105.624 38.912 107.203 33.92C107.587 32.6827 108.206 31.7867 109.059 31.232C109.955 30.6347 111.192 30.336 112.771 30.336C113.624 30.336 114.222 30.4427 114.563 30.656C114.904 30.8693 115.075 31.2747 115.075 31.872C115.075 32.5547 114.755 34.0907 114.115 36.48C113.688 38.1867 113.347 39.68 113.091 40.96C112.835 42.24 112.622 43.8187 112.451 45.696C113.859 42.0267 115.438 39.04 117.187 36.736C118.936 34.432 120.643 32.7893 122.307 31.808C124.014 30.8267 125.571 30.336 126.979 30.336C128.344 30.336 129.368 30.6987 130.051 31.424C130.776 32.1067 131.139 33.1307 131.139 34.496C131.139 35.6053 130.904 37.696 130.435 40.768C130.008 43.3707 129.667 45.8453 129.411 48.192C129.155 50.496 127.605 54.08 132.215 54.08C134.442 53.8674 137.624 52.3945 137.213 56.3617C136.782 60.527 126.296 60.48 124.803 60.48C123.395 60.48 122.371 60.1173 121.731 59.392C121.091 58.6667 120.771 57.5787 120.771 56.128C120.771 54.4213 121.07 51.6053 121.667 47.68C122.179 44.2667 122.435 42.0907 122.435 41.152C122.435 40.4693 122.2 40.128 121.731 40.128C121.176 40.128 120.387 40.8533 119.363 42.304C118.382 43.712 117.358 45.5893 116.291 47.936C115.267 50.2827 114.435 52.7573 113.795 55.36C113.326 57.3653 112.771 58.7307 112.131 59.456C111.534 60.1387 110.574 60.48 109.251 60.48Z" fill="#D29C9C"/>
          <path d="M8.704 60.48C6.05867 60.48 3.94667 59.52 2.368 57.6C0.789333 55.68 0 53.1627 0 50.048C0 46.6347 0.789333 43.4133 2.368 40.384C3.94667 37.312 6.03733 34.8587 8.64 33.024C11.2853 31.1467 14.08 30.208 17.024 30.208C17.9627 30.208 18.5813 30.4 18.88 30.784C19.2213 31.1253 19.4987 31.7653 19.712 32.704C20.608 32.5333 21.5467 32.448 22.528 32.448C24.6187 32.448 25.664 33.1947 25.664 34.688C25.664 35.584 25.344 37.7173 24.704 41.088C23.7227 45.9947 23.232 49.408 23.232 51.328C23.232 51.968 23.3813 52.48 23.68 52.864C24.0213 53.248 24.448 53.44 24.96 53.44C25.7707 53.44 26.752 52.928 27.904 51.904C29.056 50.8373 30.6133 49.1307 32.576 46.784C33.088 46.1867 33.664 45.888 34.304 45.888C34.8587 45.888 35.2853 46.144 35.584 46.656C35.9253 47.168 36.096 47.872 36.096 48.768C36.096 50.4747 35.6907 51.7973 34.88 52.736C33.1307 54.912 31.2747 56.7467 29.312 58.24C27.3493 59.7333 25.4507 60.48 23.616 60.48C22.208 60.48 20.9067 60.0107 19.712 59.072C18.56 58.0907 17.6853 56.768 17.088 55.104C14.8693 58.688 12.0747 60.48 8.704 60.48ZM11.008 54.016C11.9467 54.016 12.8427 53.4613 13.696 52.352C14.5493 51.2427 15.168 49.7707 15.552 47.936L17.92 36.16C16.128 36.2027 14.464 36.8853 12.928 38.208C11.4347 39.488 10.24 41.1947 9.344 43.328C8.448 45.4613 8 47.7227 8 50.112C8 51.4347 8.256 52.416 8.768 53.056C9.32267 53.696 10.0693 54.016 11.008 54.016Z" fill="url(#lg0)"/>
          <path d="M38.7665 60.48C35.9932 60.48 33.9665 59.4987 32.6865 57.536C31.4492 55.5733 30.8305 52.9707 30.8305 49.728C30.8305 47.808 31.0652 45.3547 31.5345 42.368C32.0465 39.3387 32.6865 36.5227 33.4545 33.92C33.8385 32.5547 34.3505 31.616 34.9905 31.104C35.6305 30.592 36.6545 30.336 38.0625 30.336C40.2385 30.336 41.3265 31.0613 41.3265 32.512C41.3265 33.5787 40.9212 36.0533 40.1105 39.936C39.0865 44.6293 38.5745 47.808 38.5745 49.472C38.5745 50.752 38.7452 51.7333 39.0865 52.416C39.4278 53.0987 40.0038 53.44 40.8145 53.44C41.5825 53.44 42.5425 52.9067 43.6945 51.84C44.8465 50.7733 46.3825 49.088 48.3025 46.784C48.8145 46.1867 49.3905 45.888 50.0305 45.888C50.5852 45.888 51.0118 46.144 51.3105 46.656C51.6518 47.168 51.8225 47.872 51.8225 48.768C51.8225 50.4747 51.4172 51.7973 50.6065 52.736C46.3825 57.8987 42.4358 60.48 38.7665 60.48Z" fill="url(#lg1)"/>
          <g clipPath="url(#lgclip)">
            <path d="M48.1737 14.5326C47.8274 14.0773 47.3949 13.6947 46.9007 13.4067C46.4066 13.1186 45.8605 12.9308 45.2938 12.8538C44.727 12.7768 44.1506 12.8123 43.5976 12.9582C43.0445 13.104 42.5256 13.3574 42.0705 13.7039L41.1261 14.4225L40.4074 13.4781C39.708 12.5589 38.672 11.9551 37.5275 11.7997C36.3829 11.6443 35.2235 11.9499 34.3043 12.6494C33.385 13.3488 32.7813 14.3848 32.6259 15.5293C32.4705 16.6739 32.7761 17.8333 33.4756 18.7526L39.4687 26.6288L47.345 20.6357C47.8002 20.2895 48.1828 19.8569 48.4709 19.3628C48.7589 18.8687 48.9468 18.3226 49.0238 17.7558C49.1007 17.1891 49.0652 16.6127 48.9194 16.0596C48.7735 15.5066 48.5201 14.9877 48.1737 14.5326Z" fill="#D29C9C"/>
          </g>
          <defs>
            <linearGradient id="lg0" x1="86.5058" y1="50.2313" x2="68.7071" y2="43.7279" gradientUnits="userSpaceOnUse">
              <stop offset="0.0665165" stopColor="#D29C9C"/><stop offset="1" stopColor="#904848"/>
            </linearGradient>
            <linearGradient id="lg1" x1="86.5058" y1="50.2313" x2="68.7071" y2="43.7279" gradientUnits="userSpaceOnUse">
              <stop offset="0.0665165" stopColor="#D29C9C"/><stop offset="1" stopColor="#904848"/>
            </linearGradient>
            <linearGradient id="lg2" x1="86.5058" y1="50.2313" x2="68.7071" y2="43.7279" gradientUnits="userSpaceOnUse">
              <stop offset="0.0665165" stopColor="#D29C9C"/><stop offset="1" stopColor="#904848"/>
            </linearGradient>
            <clipPath id="lgclip">
              <rect width="19" height="19" fill="white" transform="translate(32.3164 8.6964) rotate(7.73233)"/>
            </clipPath>
          </defs>
        </svg>
        <p style={{ fontSize: 13, color: '#b4aca2', fontFamily: sans, marginTop: 8, letterSpacing: 0.3 }}>your caregiving companion</p>
      </Link>

      {/* Form */}
      <div style={{ width: '100%', maxWidth: 400 }}>

        {/* ─── Forgot password ─── */}
        {mode === 'forgot' ? (
          <>
            <p style={{ fontFamily: serif, fontSize: 28, color: '#26201a', marginBottom: 6, letterSpacing: -0.5 }}>{resetSent ? 'Check your inbox' : 'Reset your password'}</p>
            <p style={{ fontSize: 13, color: '#8a8076', marginBottom: 24, lineHeight: 1.65, fontFamily: sans }}>
              {resetSent
                ? 'If an account with this email exists, a reset link should arrive there shortly. Be sure to check spam if you do not see it.'
                : "Enter your email and we'll send you a link to reset your password."}
            </p>

            {!resetSent && (
              <form onSubmit={handleForgot} noValidate>
                <label style={labelStyle}>Email</label>
                <input type="email" value={email} onChange={e => { setEmail(e.target.value); setServerErr({ field: null, msg: '' }); }} placeholder="you@example.com" autoComplete="email" style={{ ...inputStyle, ...errBorder(errors.email) }} />
                <FieldError msg={errors.email} />
                <div style={{ height: 16 }} />
                {error && <p style={{ fontSize: 12, color: '#904848', background: '#fdf6f5', padding: '8px 12px', borderRadius: 8, marginBottom: 14, fontFamily: sans }}>{error}</p>}
                <button type="submit" disabled={loading} style={{ width: '100%', background: loading ? '#ede5d8' : '#904848', color: '#fff', border: 'none', borderRadius: 14, padding: '15px 0', fontSize: 15, fontWeight: 700, cursor: loading || !email.trim() ? 'default' : 'pointer', transition: 'background 0.2s', fontFamily: sans }}>
                  {loading ? 'Sending…' : 'Send reset link'}
                </button>
              </form>
            )}
            <button onClick={() => switchMode('signin')} style={{ width: '100%', background: 'none', border: 'none', marginTop: 20, color: '#8a8076', fontSize: 13, cursor: 'pointer', fontFamily: sans }}>
              ← <span style={{ color: '#904848', fontWeight: 700 }}>Back to sign in</span>
            </button>
          </>
        ) : (
          /* ─── Sign in / Sign up ─── */
          <>
            <p style={{ fontFamily: serif, fontSize: 28, color: '#26201a', marginBottom: 24, letterSpacing: -0.5 }}>
              {mode === 'signin' ? 'Sign in' : 'Create an account'}
            </p>

            <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {mode === 'signup' && (
                <div>
                  <label style={labelStyle}>Your name</label>
                  <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" autoComplete="name" style={inputStyle} />
                </div>
              )}

              <div>
                <label style={labelStyle}>Email</label>
                <input type="email" value={email} onChange={e => { setEmail(e.target.value); setServerErr({ field: null, msg: '' }); }} placeholder="you@example.com" autoComplete="email" style={{ ...inputStyle, ...errBorder(errors.email) }} />
                <FieldError msg={errors.email} />
              </div>

              <div>
                <label style={labelStyle}>Password</label>
                <PasswordInput key={mode} value={password} onChange={e => { setPassword(e.target.value); setServerErr({ field: null, msg: '' }); }} placeholder="••••••••" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} style={{ ...inputStyle, ...errBorder(errors.password) }} />
                <FieldError msg={errors.password} />
                {mode === 'signup' && password.length > 0 && (
                  <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {[
                      { label: 'At least 8 characters', ok: password.length >= 8 },
                      { label: 'At least one uppercase letter', ok: /[A-Z]/.test(password) },
                      { label: 'At least one number', ok: /[0-9]/.test(password) },
                    ].map(({ label, ok }) => (
                      <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <div style={{ width: 16, height: 16, borderRadius: '50%', background: ok ? '#4a9e7a' : '#ede5d8', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'background 0.2s' }}>
                          {ok && <svg width="9" height="7" viewBox="0 0 9 7" fill="none"><path d="M1 3.5L3.5 6L8 1" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                        </div>
                        <span style={{ fontSize: 12, color: ok ? '#3a7a5a' : '#8a8076', fontFamily: sans, transition: 'color 0.2s' }}>{label}</span>
                      </div>
                    ))}
                  </div>
                )}
                {mode === 'signin' && (
                  <div style={{ textAlign: 'right', marginTop: 6 }}>
                    <button type="button" onClick={() => switchMode('forgot')} style={{ background: 'none', border: 'none', color: '#904848', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '2px 0', fontFamily: sans }}>
                      Forgot password?
                    </button>
                  </div>
                )}
              </div>

              {mode === 'signup' && <TermsCheckbox checked={agreed} onChange={setAgreed} error={errors.terms} />}

              {error && <p style={{ fontSize: 12, color: '#904848', background: '#fdf6f5', padding: '8px 12px', borderRadius: 8, fontFamily: sans, margin: 0 }}>{error}</p>}

              <button type="submit" disabled={loading}
                style={{ width: '100%', background: loading ? '#ede5d8' : '#904848', color: '#fff', border: 'none', borderRadius: 14, padding: '15px 0', fontSize: 15, fontWeight: 700, cursor: 'pointer', transition: 'background 0.2s', fontFamily: sans, marginTop: 4 }}>
                {loading ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
              </button>
            </form>

            <button onClick={() => switchMode(mode === 'signin' ? 'signup' : 'signin')} style={{ width: '100%', background: 'none', border: 'none', marginTop: 20, color: '#8a8076', fontSize: 13, cursor: 'pointer', fontFamily: sans }}>
              {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
              <span style={{ color: '#904848', fontWeight: 700 }}>{mode === 'signin' ? 'Create one' : 'Sign in'}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
