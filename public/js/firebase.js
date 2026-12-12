// Firebase Authentication, loaded only when someone taps Watch, opens their account or the admin.
// The web config is public by design; access is enforced by the Worker and Firestore rules.
export const firebaseConfig = {
  apiKey: 'AIzaSyBREviTKevzSgE_eIzyG5c4MQ7zfcEH3Po',
  authDomain: 'lumendeo-tv.firebaseapp.com',
  projectId: 'lumendeo-tv',
  storageBucket: 'lumendeo-tv.firebasestorage.app',
  messagingSenderId: '847251575446',
  appId: '1:847251575446:web:da71aca50dcdb5222828b7',
  measurementId: 'G-H546G52K7Z',
};

const V = '13.4.0';
let loading;

export function loadFirebase() {
  if (loading) return loading;
  // Give up after 12 seconds rather than spin forever; the next call tries again.
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('Sign-in could not load. Check your connection and reload the page.')), 12000); });
  const load = Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
  ]).then(([app, authMod]) => {
    const a = app.getApps().length ? app.getApp() : app.initializeApp(firebaseConfig);
    return { auth: authMod.getAuth(a), m: authMod };
  });
  loading = Promise.race([late, load]).finally(() => clearTimeout(timer)).catch((e) => { loading = null; throw e; });
  return loading;
}
