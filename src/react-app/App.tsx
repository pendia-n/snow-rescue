import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { RIDGES, type Hud } from "./game/types";
import { World } from "./game/world";
import "./App.css";

function clock(time: number) {
  const seconds = Math.floor(time);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function Panel({ children, variant = "" }: { children: ReactNode; variant?: string }) {
  return <section className={"panel " + variant}>{children}</section>;
}

function Celebration({ ridge }: { ridge: number }) {
  const jumping = ridge % 2 === 1;
  return (
    <div className="celebration" role="img" aria-label={jumping ? "The rescued girl jumps and claps" : "The rescued man stands up and smiles"}>
      <span className="celebration-sun" />
      <span className="celebration-ground" />
      <div className={"traveler " + (jumping ? "traveler-jump" : "traveler-stand")}>
        <span className="head"><i /><b /><em /></span>
        <span className="ponytail" />
        <span className="body"><i /></span>
        <span className="limb arm-left" />
        <span className="limb arm-right" />
        <span className="limb leg-left" />
        <span className="limb leg-right" />
      </div>
      <span className="spark spark-one">✦</span>
      <span className="spark spark-two">✧</span>
      <span className="spark spark-three">✦</span>
    </div>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const worldRef = useRef<World | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let world: World;
    try {
      world = new World(canvas, setHud);
    } catch {
      const notice = requestAnimationFrame(() => setUnavailable(true));
      return () => cancelAnimationFrame(notice);
    }
    worldRef.current = world;
    let frame = 0;
    let previous = performance.now();
    const loop = (now: number) => {
      world.frame((now - previous) / 1000);
      previous = now;
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      world.destroy();
      worldRef.current = null;
    };
  }, []);

  const [notice,setNotice]=useState('');
  const [checking,setChecking]=useState(false);
  const submittedClear=useRef<string|null>(null);
  const [clearedInfo,setClearedInfo]=useState<{id:string;count:number;seed:number}|null>(null);
  async function buyContinuation(){
    if(checking)return;
    setChecking(true);
    try{await worldRef.current?.continueWithTokens();}
    catch(error){setNotice((error as Error).message);}
    finally{setChecking(false);}
  }
  async function challenge(advance=false){
    const world=worldRef.current;if(!world||checking)return;
    setChecking(true);
    try{
      const response=await fetch('/api/streak/'+(advance?'clear':'start'),{method:'POST',
        body:JSON.stringify(advance?{...world.challenge,inputs:world.replay}:{})});
      if(response.status===401){location.href='/auth/start';return}
      if(!response.ok)throw Error('Ridge could not be verified. Try again.');
      const info=await response.json();
      if(advance){setClearedInfo(info);}else{setClearedInfo(null);world.startChallenge(info);}
      setNotice(advance && info.count % 10 === 0 ? '10 more verified rescues · 2 Balagan tokens earned' : '');
    }catch(error){setNotice((error as Error).message)}finally{setChecking(false)}
  }
  const mode = hud?.mode ?? "menu";
  const playing = mode === "play";
  useEffect(()=>{
    const world=worldRef.current;
    if(mode!=='clear'||!world?.challenge||checking)return;
    const key=world.challenge.id+':'+world.challenge.count;
    if(submittedClear.current===key)return;
    submittedClear.current=key;
    void challenge(true);
  },[mode,checking]);
  function nextVerified(){
    if(!clearedInfo)return;
    worldRef.current?.startChallenge(clearedInfo);
    setClearedInfo(null);
  }

  const visit = (method: "openMenu" | "openSelect" | "resume" | "pause" | "backToLantern" | "restartRun" | "nextRidge") => () => worldRef.current?.[method]();
  const begin = (index: number) => () => worldRef.current?.begin(index);
  const touch = (key: "left" | "right" | "jump" | "down") => {
    const release = () => worldRef.current?.setTouch({ [key]: false });
    return {
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        worldRef.current?.sfx.unlock();
        worldRef.current?.setTouch(key === "jump" ? { jump: true, jumpEdge: true } : { [key]: true });
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
    };
  };

  return (
    <div className="app">
      <header className="site-head">
        <a className="brand" href="/" aria-label="Snow Rescue home">
          <img className="brand-mark" src="/brand.svg" alt="" width="36" height="36" />
          <span>SNOW <b>RESCUE</b></span>
        </a>
        <a className="hub-link" href="https://balagan.live/#games">On Balagan <span aria-hidden="true">↗</span></a>
      </header>

      <main className={"main mode-" + mode}>
        <section className="field" aria-label="Snow Rescue game">
          <header className="field-head">
            <div>
              <span className="label">{playing || mode === "pause" || mode === "clear" || mode === "dead" ? "Ridge " + ((hud?.runRescues ?? 0) + 1) : "Alpine rescue game"}</span>
              <strong>{playing || mode === "pause" || mode === "clear" || mode === "dead" ? hud?.name : "The trailhead"}</strong>
            </div>
            <div className="field-actions">
              {hud && mode !== "menu" && mode !== "select" && <span className="timer" aria-label={"Elapsed " + clock(hud.time)}>{clock(hud.time)}</span>}
              {hud && <button className="small" type="button" aria-pressed={hud.muted} onClick={() => worldRef.current?.toggleMute()}>{hud.muted ? "Sound off" : "Sound on"}</button>}
              {playing && <button className="small" type="button" onClick={visit("pause")} data-l10n="Pause">Pause</button>}
            </div>
          </header>

          <div className="view">
            <div className="scene">
              <div role="status" style={{position:"relative",zIndex:5,background:notice?"#172a38":undefined,padding:notice?"10px":0}}>{notice}</div><canvas ref={canvasRef} aria-label="Snowy platforms, climber, lanterns and rescue beacon" />
              {playing && <div className="scene-hud">
                <span>◆ {hud?.coinBalance} coins</span>
                <span>♨ {hud?.lit} / {hud?.lanterns} lanterns</span>
                {worldRef.current?.challenge && <span>{hud?.runRescues} verified rescues</span>}
                {hud?.snowballNear && <span>Snowball · Jump</span>}
                {hud && Math.abs(hud.wind) > .2 && <span>Gust {hud.wind > 0 ? "→" : "←"}</span>}
              </div>}
            </div>

            {unavailable && <Panel variant="menu-panel"><h1>Snow Rescue</h1><p>This browser couldn’t start the game. Try reloading or opening the page in another browser.</p></Panel>}
            {mode === "menu" && !unavailable && (
              <Panel variant="menu-panel">
                <p className="label">Endless ridges · Free solo play</p>
                <h1>Snow <br />Rescue</h1>
                <p>Cross the ridge, light the lanterns, and reach the traveler waiting at the beacon.</p>
                <div className="choices">
                  <button className="primary" type="button" disabled={!hud} onClick={() => challenge()}>Start climbing <span aria-hidden="true">→</span></button>
                  <button type="button" disabled={checking || !hud} onClick={begin(0)}>Practice without rewards</button>
                </div>
              </Panel>
            )}

            {mode === "select" && hud && (
              <Panel variant="ridge-panel">
                <div className="panel-top"><h2 data-l10n="Choose a ridge">Choose a ridge</h2><button className="small" type="button" onClick={visit("openMenu")} data-l10n="Back">Back</button></div>
                <ol className="ridges">
                  {RIDGES.map((ridge, index) => (
                    <li key={ridge.name}>
                      <div className="ridge-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</div>
                      <div className="ridge-info"><strong>{ridge.name}</strong><span>{ridge.blurb}</span><small>Route {hud.seeds[index]}{hud.clears[index] ? " · Rescued" : ""}</small></div>
                      <button className="small ridge-seed" type="button" title={"Generate a new route for " + ridge.name} onClick={() => worldRef.current?.reroll(index)}>New route</button>
                      <button className="small primary" type="button" aria-label={"Climb " + ridge.name} onClick={begin(index)} data-l10n="Climb">Climb</button>
                    </li>
                  ))}
                </ol>
              </Panel>
            )}

            {mode === "pause" && (
              <Panel variant="result-panel"><p className="label">Paused</p><h2>Take a breath.</h2><p>The ridge will wait.</p>
                <div className="choices">
                  <button className="primary" type="button" onClick={visit("resume")} data-l10n="Resume climb">Resume climb</button>
                  <button type="button" onClick={visit("restartRun")}>Restart run</button>
                </div>
              </Panel>
            )}

            {mode === "dead" && (
              <Panel variant="result-panel">
                <p className="label">Lost your footing</p>
                <h2>{hud && hud.revivesLeft > 0 && hud.coinBalance >= (worldRef.current?.reviveCost ?? 10) ? "The lantern is still lit." : "Your run is over."}</h2>
                <p>{hud?.runRescues} rescued · {hud?.coinBalance} coins · {hud?.revivesLeft} revives left</p>
                {worldRef.current?.challenge && <p>Returning to a lantern ends eligibility for verified checkpoint rewards in this run.</p>}
                <div className="choices">
                  {hud?.canContinue && <button type="button" disabled={checking} onClick={buyContinuation}>Continue · 3 Balagan tokens</button>}
                  {hud && hud.revivesLeft > 0 && hud.coinBalance >= (worldRef.current?.reviveCost ?? 10) && <button className="primary" type="button" onClick={visit("backToLantern")}>Return to lantern · {worldRef.current?.reviveCost ?? 10} coins</button>}
                  <button type="button" onClick={visit("restartRun")}>Start a new run</button>
                  <button type="button" onClick={visit("openMenu")} data-l10n="Back">Back</button>
                </div>
              </Panel>
            )}

            {mode === "clear" && hud && (
              <Panel variant="result-panel finish-panel">
                <Celebration key={hud.ridge} ridge={hud.ridge} />
                <div><p className="label">Ridge cleared</p><h2>Rescue complete!</h2>
                  <p>{hud.name} · {clock(hud.time)} · {hud.coins}/{hud.coinMax} markers</p>
                  <div className="choices">
                    {hud.canSkip && <button type="button" onClick={()=>worldRef.current?.nextRidge(true)}>Use airplane · skip next ridge</button>}
                    <button className="primary" type="button" disabled={checking} onClick={worldRef.current?.challenge ? (clearedInfo ? nextVerified : () => challenge(true)) : visit("nextRidge")}>Next ridge</button>
                    <button type="button" onClick={visit("openMenu")} data-l10n="Back">Back</button>
                  </div>
                </div>
              </Panel>
            )}
          </div>

          {playing && (
            <div className="control-dock">
              <div className="movement">
                <button type="button" aria-label="Move left" {...touch("left")}>←</button>
                <button type="button" aria-label="Move right" {...touch("right")}>→</button>
              </div>
              <p className="dock-tip">{hud?.tip ? "Tap Jump again in the air." : "Reach the orange beacon."}</p>
              <div className="movement">
                <button type="button" className="drop" aria-label="Hold to drop through platforms" {...touch("down")}>↓</button>
                <button type="button" className="primary jump" aria-label="Jump" {...touch("jump")} data-l10n="Jump">Jump</button>
              </div>
            </div>
          )}
        </section>

        <aside className="guide" aria-label="How to play">
          <div><strong>Read the ridge</strong><p>Double jump across gaps and watch for ice, snowballs, and gusts. You get two lantern revives each round. Each costs 10 coins on snow ridges or 20 coins on volcano ridges. Five volcano ridges follow every 15 snow ridges. After using both revives, spend 3 Balagan tokens to return immediately and unlock one additional lantern revive in that round. In free play, a rare airplane may appear starting at ridge 12. Pick it up and clear the ridge to keep it. Use it after a clear to skip the next ridge. If you fall before the clear, the pickup is lost. After using it, another can appear 12 ridges later. Leaving the run clears it.</p></div>
          <div className="input-guide"><strong>Keyboard or touch</strong><p><kbd>←</kbd> <kbd>→</kbd> move <kbd>Space</kbd> jump <kbd>↓</kbd> + jump drops through thin shelves.</p></div>
        </aside>
      </main>
      <footer>Snow Rescue is free to play.</footer>
    </div>
  );
}
