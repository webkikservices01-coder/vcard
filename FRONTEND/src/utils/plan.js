import { useEffect, useState } from 'react';

export const PLANS = {
  DIGITAL: 'DIGITAL CARD',
  SMART_AI: 'SMART AI CARD',
  AI_AGENT_PRO: 'AI AGENT PRO',
};

// Smart AI Card + AI Agent Pro: chatbot assistant, AI persona, card AI chat
export const CHAT_FILL_PLANS = [PLANS.SMART_AI, PLANS.AI_AGENT_PRO];

// Voice assistant to fill vCard details
export const VOICE_FILL_PLANS = [PLANS.SMART_AI, PLANS.AI_AGENT_PRO];

// Pricing is switched off for now: no plans/prices/upgrade prompts are shown and every
// feature is open to all users. Set VITE_PRICING_ENABLED=true to bring pricing back.
// The plan's name as people see it: the server's 'Free Trial' (no paid plan) is the Free plan.
export const planLabel = (plan) => (!plan || plan === 'Free Trial' || plan === 'Free' ? 'FREE' : plan);

export const PRICING_ENABLED = import.meta.env.VITE_PRICING_ENABLED === 'true';

export const hasChatFill = (plan) => !PRICING_ENABLED || CHAT_FILL_PLANS.includes(plan);
export const hasVoiceFill = (plan) => !PRICING_ENABLED || VOICE_FILL_PLANS.includes(plan);

// The AI chatbot on public cards and its settings page come with the paid plans (the Free plan has
// no AI chatbot; same rule as the backend's hasCardAi with FREE_AI_CHATS = 0).
export const hasCardAi = (plan) => hasChatFill(plan);

// The dashboard's AI assistant (Jarvis, chat + voice) is on for every user (same switch as the
// backend's DASHBOARD_AI_FOR_ALL). Set VITE_DASHBOARD_AI_FOR_ALL=false to make it plan-only again.
export const DASHBOARD_AI_FOR_ALL = import.meta.env.VITE_DASHBOARD_AI_FOR_ALL !== 'false';
export const hasDashboardAi = (plan) => DASHBOARD_AI_FOR_ALL || hasChatFill(plan);

// Fetches the logged-in user's plan for pages that need to gate a single
// feature (e.g. the voice-fill button) without pulling in the full dashboard layout.
export const usePlan = () => {
  const [plan, setPlan] = useState(null);
  useEffect(() => {
    let active = true;
    // axios loads on demand: this file is in the app's main bundle, which every page downloads.
    import('axios').then(({ default: axios }) => axios.get(`${import.meta.env.VITE_API_URL}/api/stats`, {
      headers: { 'x-auth-token': localStorage.getItem('token') },
    })).then(res => { if (active) setPlan(res.data?.user?.plan || res.data?.currentPlan || null); }).catch(() => {});
    return () => { active = false; };
  }, []);
  return plan;
};
