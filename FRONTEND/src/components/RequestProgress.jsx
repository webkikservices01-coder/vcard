import { useEffect, useState } from 'react';
import axios from 'axios';

// Thin bar at the top of the dashboard while any API request is running, so a slow load never
// looks like a frozen or blank page. Appears only after 150ms (fast requests don't flash it).
export default function RequestProgress() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let pending = 0;
    let timer;
    const update = () => {
      clearTimeout(timer);
      if (pending > 0) timer = setTimeout(() => setShow(true), 150);
      else setShow(false);
    };
    const start = (cfg) => { pending++; update(); return cfg; };
    const end = () => { pending = Math.max(0, pending - 1); update(); };
    const req = axios.interceptors.request.use(start, (e) => { end(); return Promise.reject(e); });
    const res = axios.interceptors.response.use((r) => { end(); return r; }, (e) => { end(); return Promise.reject(e); });
    return () => {
      clearTimeout(timer);
      axios.interceptors.request.eject(req);
      axios.interceptors.response.eject(res);
    };
  }, []);
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[10001] h-[3px] overflow-hidden" style={{ opacity: show ? 1 : 0, transition: 'opacity .2s' }}>
      <div className="reqbar h-full w-1/3 rounded-full bg-[#E70C65]" style={{ animation: show ? 'reqbar 1.1s ease-in-out infinite' : 'none' }} />
      <style>{'@keyframes reqbar{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}@media (prefers-reduced-motion:reduce){.reqbar{animation:none!important;width:100%!important}}'}</style>
    </div>
  );
}
