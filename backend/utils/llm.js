// The text AI behind every feature (card chat, Jarvis, bio, themes, card scan, imports, invites).
// Callers use the Anthropic Messages shape: client.messages.create({ model, max_tokens, system,
// messages, tools }) → { content: [text | tool_use blocks], stop_reason, usage }.
//
// NVIDIA_API_KEY set → NVIDIA (build.nvidia.com, OpenAI-compatible chat completions); this file
// translates both ways, so callers don't change. Otherwise Anthropic (ANTHROPIC_API_KEY).
//   NVIDIA_MODEL         default nvidia/nemotron-3.5-super-vl-120b-a12b (text + images + tools;
//                        ~2-3 s, good Hinglish — picked from a test of the models on the key, Nov 2026)
//   NVIDIA_VISION_MODEL  for requests with images (default: NVIDIA_MODEL)
//   NVIDIA_API_BASE      default https://integrate.api.nvidia.com/v1
//   NVIDIA_THINKING      'on' lets the model reason before answering (slower; off by default)
const axios = require('axios');

const useNvidia = () => !!process.env.NVIDIA_API_KEY;
const isLlmConfigured = () => useNvidia() || !!process.env.ANTHROPIC_API_KEY;
const NV_MODEL = () => process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const NV_BASE = () => (process.env.NVIDIA_API_BASE || 'https://integrate.api.nvidia.com/v1').replace(/\/$/, '');

// Anthropic content (string or blocks) → OpenAI message(s).
function toOpenAiMessages(system, messages) {
  const out = [];
  const sys = Array.isArray(system) ? system.map((b) => b.text || '').join('\n') : system;
  if (sys) out.push({ role: 'system', content: String(sys) });
  for (const m of messages || []) {
    if (typeof m.content === 'string') {
      out.push({ role: m.role, content: m.content });
      continue;
    }
    const blocks = m.content || [];
    if (m.role === 'assistant') {
      const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
      const calls = blocks.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input || {}) } }));
      out.push({ role: 'assistant', content: text || (calls.length ? null : ''), ...(calls.length ? { tool_calls: calls } : {}) });
      continue;
    }
    // user: tool results become "tool" messages; text and images stay in one user message.
    for (const b of blocks.filter((x) => x.type === 'tool_result')) {
      const c = typeof b.content === 'string' ? b.content : (b.content || []).map((x) => x.text || '').join('\n');
      out.push({ role: 'tool', tool_call_id: b.tool_use_id, content: c });
    }
    const parts = [];
    for (const b of blocks) {
      if (b.type === 'text') parts.push({ type: 'text', text: b.text });
      else if (b.type === 'image' && b.source?.type === 'base64') parts.push({ type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } });
      else if (b.type === 'image' && b.source?.type === 'url') parts.push({ type: 'image_url', image_url: { url: b.source.url } });
    }
    if (parts.length) out.push({ role: 'user', content: parts.every((p) => p.type === 'text') ? parts.map((p) => p.text).join('\n') : parts });
  }
  return out;
}

const hasImages = (messages) => (messages || []).some((m) => Array.isArray(m.content) && m.content.some((b) => b.type === 'image'));
// Reasoning models may put their thinking in <think>…</think>; never show it.
const stripThinking = (s) => String(s || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*?<\/think>/i, '').trim();

async function nvidiaCreate({ max_tokens = 1024, system, messages, tools, temperature, tool_choice }) {
  const model = hasImages(messages) ? process.env.NVIDIA_VISION_MODEL || NV_MODEL() : NV_MODEL();
  const body = {
    model,
    max_tokens,
    temperature: temperature ?? 0.5,
    messages: toOpenAiMessages(system, messages),
    // Nemotron "thinks" first by default: slower (~2 s) and it can use up max_tokens before the
    // answer. Off unless NVIDIA_THINKING=on (answers then come in ~0.6 s).
    ...(process.env.NVIDIA_THINKING === 'on' ? {} : { chat_template_kwargs: { enable_thinking: false } }),
  };
  if (tools?.length) {
    body.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description || '', parameters: t.input_schema || t.parameters || { type: 'object', properties: {} } } }));
    body.tool_choice = tool_choice?.type === 'tool' ? { type: 'function', function: { name: tool_choice.name } } : 'auto';
  }
  let data;
  for (let attempt = 1; ; attempt++) {
    try {
      ({ data } = await axios.post(`${NV_BASE()}/chat/completions`, body, {
        headers: { Authorization: `Bearer ${process.env.NVIDIA_API_KEY}`, 'Content-Type': 'application/json' },
        timeout: 60000,
      }));
      break;
    } catch (err) {
      const s = err.response?.status;
      // Busy (429 / 5xx): one quick retry.
      if (attempt < 2 && (!s || s === 429 || s >= 500)) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      const d = err.response?.data;
      throw Object.assign(new Error(`NVIDIA ${s || ''}: ${d?.detail || d?.error?.message || d?.title || err.message}`.trim()), { status: s });
    }
  }
  const choice = data.choices?.[0] || {};
  const msg = choice.message || {};
  const content = [];
  const text = stripThinking(msg.content);
  if (text) content.push({ type: 'text', text });
  for (const c of msg.tool_calls || []) {
    let input = {};
    try {
      input = JSON.parse(c.function?.arguments || '{}');
    } catch {
      /* leave empty */
    }
    content.push({ type: 'tool_use', id: c.id || `call_${Math.random().toString(36).slice(2)}`, name: c.function?.name, input });
  }
  const usedTool = content.some((b) => b.type === 'tool_use');
  return {
    id: data.id,
    model: data.model || model,
    role: 'assistant',
    content,
    stop_reason: usedTool ? 'tool_use' : choice.finish_reason === 'length' ? 'max_tokens' : 'end_turn',
    usage: { input_tokens: data.usage?.prompt_tokens || 0, output_tokens: data.usage?.completion_tokens || 0 },
  };
}

let anthropicClient = null;
// The client every feature uses (null when no AI key is set).
function getLLM() {
  if (useNvidia()) return { provider: 'nvidia', messages: { create: nvidiaCreate } };
  if (!process.env.ANTHROPIC_API_KEY) return null;
  if (!anthropicClient) {
    const Anthropic = require('@anthropic-ai/sdk');
    anthropicClient = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    anthropicClient.provider = 'anthropic';
  }
  return anthropicClient;
}

// How live AI calls run: 'openai' (OpenAI Realtime, needs OPENAI_API_KEY), 'llm' (browser speech
// + the text AI above, one turn at a time) or '' (no calls). AI_CALL_ENGINE=openai|llm picks one;
// otherwise NVIDIA_API_KEY means 'llm' (everything on NVIDIA), else OpenAI if its key is set.
function callEngine() {
  const want = String(process.env.AI_CALL_ENGINE || '').toLowerCase();
  if (want === 'openai' && process.env.OPENAI_API_KEY) return 'openai';
  if ((want === 'llm' || want === 'nvidia') && isLlmConfigured()) return 'llm';
  if (useNvidia()) return 'llm';
  if (process.env.OPENAI_API_KEY) return 'openai';
  return '';
}

module.exports = { callEngine, getLLM, isLlmConfigured, useNvidia, nvidiaModel: NV_MODEL, toOpenAiMessages };
