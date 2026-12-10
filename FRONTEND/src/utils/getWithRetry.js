import axios from 'axios';

// GET that survives the backend's cold start: the first request after a quiet spell can time out
// or 5xx while the serverless function and its DB connection wake up. Retries those (not 4xx).
export async function getWithRetry(url, config = {}, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      return await axios.get(url, { timeout: 15000, ...config });
    } catch (err) {
      const s = err.response?.status;
      if (i >= tries || (s && s < 500)) throw err;
      await new Promise((r) => setTimeout(r, 700 * i));
    }
  }
}
