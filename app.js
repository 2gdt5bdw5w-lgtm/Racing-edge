let region = "both";
const $ = id => document.getElementById(id);
document.querySelectorAll(".region").forEach(btn => btn.addEventListener("click", () => {
  region = btn.dataset.region;
  document.querySelectorAll(".region").forEach(b => b.classList.toggle("active", b === btn));
}));
function esc(s) { return String(s ?? "—").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
async function status() {
  try {
    const r = await fetch("/api/status"); const s = await r.json();
    $("connection").textContent = s.configured ? "Data feed connected" : "Data feed not configured";
    $("connection").style.borderColor = s.configured ? "#a7d28e" : "#b58c52";
  } catch { $("connection").textContent = "Server unavailable"; }
}
function render(data) {
  const races = data.races || [];
  $("summary").hidden = false;
  $("summary").innerHTML = `<div class="stat"><b>${races.length}</b> races</div><div class="stat"><b>${races.reduce((n,r)=>n+(r.runners||[]).length,0)}</b> runners</div><div class="stat"><b>${esc(data.date)}</b> selected date</div>`;
  if (!races.length) { $("results").innerHTML = `<div class="panel">No races returned for this selection.</div>`; return; }
  $("results").innerHTML = races.map(r => {
    const runners = [...(r.runners||[])].sort((a,b)=>(b._indicativeWin||0)-(a._indicativeWin||0));
    return `<article class="race"><div class="racehead"><div><h3>${esc(r.course)} · ${esc(r.off_time)}</h3><p>${esc(r.race_name)} · ${esc(r.type)} · ${esc(r.distance_round||r.distance_f||"")}</p></div><div class="racemeta">${esc(r.going||"Going not supplied")} · ${esc(r.region||"")}</div></div><div class="tablewrap"><table><thead><tr><th>Horse</th><th>Form</th><th>OR</th><th>Jockey / Trainer</th><th>Indicative win</th><th>Indicative place</th><th>Avg odds</th></tr></thead><tbody>${runners.map(h=>`<tr><td>${esc(h.horse)} <span class="tag">${esc(h.number||"")}</span></td><td>${esc(h.form||"—")}</td><td>${esc(h.ofr||"—")}</td><td>${esc(h.jockey||"—")}<br><span class="muted">${esc(h.trainer||"")}</span></td><td class="percent">${h._indicativeWin==null?"—":h._indicativeWin+"%"}</td><td class="percent">${h._indicativePlace==null?"—":h._indicativePlace+"%"}</td><td class="muted">Unavailable</td></tr>`).join("")}</tbody></table></div></article>`;
  }).join("");
}
$("load").addEventListener("click", async () => {
  const button = $("load"); button.disabled = true; button.textContent = "Loading…";
  $("notice").className = "notice"; $("notice").textContent = "Fetching authorised racecard data…";
  $("results").innerHTML = ""; $("summary").hidden = true;
  try {
    const r = await fetch(`/api/racecards?day=${encodeURIComponent($("day").value)}&region=${encodeURIComponent(region)}`);
    const data = await r.json();
    if (!r.ok) throw new Error(data.message || data.error || "Request failed");
    render(data);
    $("notice").textContent = `Data retrieved ${new Date(data.updatedAt).toLocaleString()}. ${data.dataNotes.join(" ")}`;
  } catch(e) {
    $("notice").className = "notice error";
    $("notice").textContent = e.message;
  } finally { button.disabled = false; button.innerHTML = 'Load racecards <span>→</span>'; }
});
status();
