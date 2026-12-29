import { lazy, Suspense, useMemo } from 'react';

const WebCard = lazy(() => import('../webcard/WebCard'));

// Placeholder contacts until the user's own are known (same as the templates' demo card).
const DEMO_LINKS = [
  { fieldType: 'Mobile / Phone', url: '+919876543210' },
  { fieldType: 'WhatsApp', url: '+919876543210' },
  { fieldType: 'Email', url: 'you@example.com' },
];

// The new user's card as it will look, built from the onboarding form (nothing saved yet).
// look: { template, palette, mode }.
export default function SmartCardPreview({ look, name, designation, company, bio, photo, links, services, height = 560 }) {
  const data = useMemo(
    () => ({
      card: {
        username: '',
        personalInfo: {
          name: name || 'Your Name',
          designation: designation || 'Your Designation',
          company: company || '',
          bio: bio || '',
          profilePic: photo || '',
        },
        dynamicLinks: links?.length ? links : DEMO_LINKS,
        themeOptions: {},
      },
      products: (services || []).map((s, i) => ({ _id: `s${i}`, kind: 'service', title: s.title, description: s.description })),
    }),
    [name, designation, company, bio, photo, links, services],
  );
  const spinner = (
    <div className="grid h-full place-items-center">
      <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#E70C65]/25 border-t-[#E70C65]" />
    </div>
  );
  return (
    <div className="mx-auto w-full max-w-[340px] rounded-[2.2rem] border-[6px] border-slate-900 bg-slate-900 shadow-2xl">
      <div
        className="relative overflow-y-auto overflow-x-hidden rounded-[1.8rem] bg-white"
        // translateZ keeps the templates' fixed bars and sheets inside the frame.
        style={{ height, transform: 'translateZ(0)', scrollbarWidth: 'none' }}
      >
        <Suspense fallback={spinner}>
          <WebCard key={`${look.template}`} template={look.template} palette={look.palette} mode={look.mode || undefined} custom={look.custom} data={data} counter={false} />
        </Suspense>
      </div>
    </div>
  );
}
