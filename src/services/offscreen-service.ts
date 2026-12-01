let creating: Promise<void> | null = null;

export async function ensureOffscreen(): Promise<void> {
  if (await chrome.offscreen.hasDocument()) return;
  if (!creating) {
    creating = (async () => {
      if (await chrome.offscreen.hasDocument()) return;
      await chrome.offscreen.createDocument({
        url: "offscreen.html",
        reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
        justification: "在后台播放 GPT-SoVITS 合成的分句音频",
      });
    })();
  }
  try {
    await creating;
  } finally {
    creating = null;
  }
}
