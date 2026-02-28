(() => {
  if (window.__JR_EXPORTER_IN_PAGE__) return;
  window.__JR_EXPORTER_IN_PAGE__ = true;

  // ---------- UI + CSS ----------
  const style = document.createElement("style");
  style.textContent = `
    #jr-panel{position:fixed;top:16px;right:16px;z-index:999999;width:380px;background:#111;color:#fff;
      border:1px solid #333;border-radius:12px;padding:12px;font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;
      box-shadow:0 10px 30px rgba(0,0,0,.35)}
    #jr-panel h3{margin:0 0 8px 0;font-size:14px}
    #jr-panel label{display:block;font-size:12px;opacity:.9;margin-top:10px;margin-bottom:4px}
    #jr-panel input{width:100%;box-sizing:border-box;padding:8px;border-radius:8px;border:1px solid #333;background:#1b1b1b;color:#fff}
    #jr-panel button{width:100%;margin-top:12px;padding:10px 12px;border-radius:10px;border:0;background:#3b82f6;color:#fff;font-weight:700;cursor:pointer}
    #jr-panel button:disabled{opacity:.6;cursor:not-allowed}
    #jr-status{margin-top:10px;font-size:12px;white-space:pre-wrap;color:#d1d5db}
    #jr-mini{margin-top:6px;font-size:11px;opacity:.75}
  `;
  document.documentElement.appendChild(style);

  const panel = document.createElement("div");
  panel.id = "jr-panel";
  panel.innerHTML = `
    <h3>Jobright Exporter</h3>
    <div id="jr-mini">All logic runs inside page. Page size fixed to 10. Parses <code>result.jobList</code> and <code>jobResult.publishTime</code>.</div>
    <label>Last time (stop when publishTime ≤ this)</label>
    <input id="jr-last" type="datetime-local" />
    <button id="jr-go">Export jobs</button>
    <div id="jr-status">Open https://jobright.ai/jobs/recommend (logged in) → set last time → Export.</div>
  `;
  document.documentElement.appendChild(panel);

  const $ = (sel) => panel.querySelector(sel);
  const setStatus = (t) => { $("#jr-status").textContent = t; };
const setStats = (t)=>{ const e=document.querySelector('#jr-stats'); if(e) e.textContent=t; };
const setBar=(p)=>{ const b=document.querySelector('#jr-bar'); if(b) b.style.width=Math.min(100,p)+'%'; };

  function safeStamp(d) { return d.toISOString().replaceAll(":", "-"); }

  // Jobright publishTime example: "2026-02-25 00:48:53"
  // Parse as LOCAL time (matches datetime-local input semantics).
  function parsePublishTimeMs(s) {
    if (!s || typeof s !== "string") return null;
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/);
    if (!m) {
      const d = new Date(s);
      return Number.isNaN(d.getTime()) ? null : d.getTime();
    }
    const [_, yy, mo, dd, hh, mm, ss] = m;
    // const d = new Date(
    //   Number(yy),
    //   Number(mo) - 1,
    //   Number(dd),
    //   Number(hh),
    //   Number(mm),
    //   Number(ss),
    //   0
    // );
    const d = new Date(s.replace(' ', 'T') + '.000Z');
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }

  // Based on sample response: result.jobList[i].jobResult.publishTime fileciteturn0file0
  function getJobTimeMs(item) {
    const t = item?.jobResult?.publishTime;
    return parsePublishTimeMs(t);
  }

  // Based on sample response: result.jobList array fileciteturn0file0
  function extractJobList(payload) {
    if (Array.isArray(payload?.result?.jobList)) return payload.result.jobList;
    if (Array.isArray(payload?.jobList)) return payload.jobList; // fallback
    return [];
  }

  async function fetchPage(position, refreshBool) {
    const url = `https://jobright.ai/swan/recommend/list/jobs?refresh=${refreshBool ? "true" : "false"}&sortCondition=1&position=${position}&count=10`;

    const res = await fetch(url, {
      method: "GET",
      mode: "cors",
      credentials: "include",
      headers: {
        "accept": "application/json, text/plain, */*",
        "x-client-type": "web"
      },
      referrer: "https://jobright.ai/jobs/recommend"
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status} ${res.statusText}\n${txt.slice(0, 300)}`);
    }
    return res.json();
  }

  function downloadJson(filename, jsonText) {
    const blob = new Blob([jsonText], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try { URL.revokeObjectURL(a.href); } catch {}
      a.remove();
    }, 1500);
  }

  async function exportJobsUntil(lastTimeMs) {
    const start = new Date();
    const pageSize = 10;
    let position = 0;
    let first = true;

    const out = []; // store full "jobList" items
    let pageNum = 0;
    let reachedCutoff = false;

    while (!reachedCutoff) {
      pageNum += 1;
      setStatus(`Fetching page ${pageNum} (position=${position}, count=${pageSize}, refresh=${first})...`);

      const payload = await fetchPage(position, first);
      first = false;

      const jobList = extractJobList(payload);
      if (!jobList.length) {
        setStatus(`No more jobList items.\nCollected: ${out.length}`);
        break;
      }

      let kept = 0;
      for (const item of jobList) {
        const t = getJobTimeMs(item);

        // If missing time, keep it (avoid data loss)
        if (t == null) {
          out.push(item);
          kept += 1;
          continue;
        }

        if (t <= lastTimeMs) {
          reachedCutoff = true;
          break;
        }

        out.push(item);
        kept += 1;
      }

      setStatus(
        `Fetched page ${pageNum}.\n` +
        `Returned: ${jobList.length}\n` +
        `Kept: ${kept}\n` +
        `Total: ${out.length}\n` +
        (reachedCutoff ? `Reached cutoff; stopping.` : `Continuing...`)
      );

      if (reachedCutoff) break;
      if (jobList.length < pageSize) break;

      position += pageSize;
      await new Promise(r => setTimeout(r, 3000));
    }

    const end = new Date();
    const filename = `jobright@${safeStamp(start)}@${safeStamp(end)}.json`;

    const jsonText = JSON.stringify({
      meta: {
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        cutoffLastTimeMs: lastTimeMs,
        cutoffLastTimeISO: new Date(lastTimeMs).toISOString(),
        pageSize,
        collectedCount: out.length
      },
      // Keep the same structure style as API response, but only the accumulated list
      result: { jobList: out }
    }, null, 2);

    downloadJson(filename, jsonText);
    setStatus(`Done ✅\nSaved: ${filename}\nItems: ${out.length}`);
  }

  $("#jr-go").addEventListener("click", async () => {
    try {
      const v = $("#jr-last").value;
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) {
        alert("Please set a valid Last time.");
        return;
      }

      $("#jr-go").disabled = true;
      await exportJobsUntil(d.getTime());
    } catch (err) {
      console.error(err);
      setStatus(`Error ❌\n${String(err?.message || err)}`);
      $("#jr-go").disabled = false;
    }
  });
})();
