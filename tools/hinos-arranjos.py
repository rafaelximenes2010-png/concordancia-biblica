"""Arranjos dos Hinos do SOLA a partir dos corais de J. S. Bach (domínio público, corpus do music21).
Gera: coro a capela, órgão + coro e orquestra. Renderiza com FluidSynth + FluidR3_GM (licença MIT)."""
import sys, subprocess, os, mido
from music21 import corpus

HINOS = {"castelo-forte":"bwv80.8","salmo-42":"bwv25.6","so-a-deus":"bwv260","bendize-alma":"bwv389","nun-danket":"bwv252",
         "jesus-minha-alegria":"bwv358","jesus-confianca":"bwv365","o-fronte":"bwv244.54","despertai":"bwv140.7","in-dulci-jubilo":"bwv368"}
SF = "/usr/share/sounds/sf2/FluidR3_GM.sf2"
TPB = 480

def vozes(bwv):
    s = corpus.parse(bwv)
    nomes = ["Soprano", "Alto", "Tenor", "Bass"]
    ps = []
    for n in nomes:
        p = next((x for x in s.parts if (x.partName or "").startswith(n)), None)
        ps.append(p)
    if any(p is None for p in ps): ps = list(s.parts)[-4:] if len(s.parts) > 4 else list(s.parts)
    out = []; ferm = set()
    for p in ps:
        notas = []
        for n in p.flatten().notes:
            if n.isChord: n = n.notes[-1]
            notas.append((float(n.offset), float(n.quarterLength), n.pitch.midi))
            if any(e.classes[0] == "Fermata" for e in n.expressions): ferm.add(float(n.offset + n.quarterLength))
        out.append(notas)
    fim = max(o + d for v in out for (o, d, _) in v)
    return out, sorted(ferm), fim

def warp(t, ferm, pausa):
    return t + pausa * sum(1 for f in ferm if f <= t + 1e-6)

# instrumentos por arranjo: lista de (canal, programa, volume, transp) por voz; cada passada pode mudar
ARR = {
 "coro": {"tempo": 60, "passes": [
    [[(0,52,100,0)], [(1,52,88,0)], [(2,52,88,0)], [(3,52,95,0)]],
    [[(0,53,105,0)], [(1,52,70,0)], [(2,52,70,0)], [(3,52,80,0)]],
    [[(0,52,112,0)], [(1,52,98,0)], [(2,52,98,0)], [(3,52,105,0)]]], "reverb": 0.8},
 "mix": {"tempo": 60, "passes": [
    [[(0,19,80,0)], [(1,19,70,0)], [(2,19,70,0)], [(3,19,78,0),(4,19,60,-12)]],
    [[(0,19,70,0),(5,52,100,0)], [(1,19,58,0),(6,52,86,0)], [(2,19,58,0),(7,52,86,0)], [(3,19,70,0),(8,52,92,0),(4,19,55,-12)]],
    [[(0,19,82,0),(5,52,110,0)], [(1,19,68,0),(6,52,96,0)], [(2,19,68,0),(7,52,96,0)], [(3,19,80,0),(8,52,100,0),(4,19,62,-12)]]], "reverb": 0.7},
 "orquestra": {"tempo": 62, "passes": [
    [[(0,48,92,0)], [(1,48,78,0)], [(2,48,78,0)], [(3,42,90,0)]],
    [[(0,40,92,0),(5,73,78,12)], [(1,68,80,0)], [(2,70,80,0)], [(3,42,92,0),(4,43,70,-12)]],
    [[(0,40,100,0),(5,73,84,12),(6,56,82,0)], [(1,48,90,0),(7,60,74,0)], [(2,48,90,0),(8,60,74,0)], [(3,42,100,0),(4,43,84,-12),(10,58,70,-12)]]], "reverb": 0.75},
}

def midi(bwv, arr, path):
    vs, ferm, fim = vozes(bwv); A = ARR[arr]; pausa = 1.0
    eventos = []; progs = {}
    dur_pass = warp(fim, ferm, pausa) + 1.5   # respiro entre as estrofes
    for pi, cfg in enumerate(A["passes"]):
        base = pi * dur_pass
        for vi, notas in enumerate(vs):
            for (ch, prog, vel, tr) in cfg[min(vi, len(cfg)-1)]:
                progs.setdefault((pi, ch), prog)
                for (o, d, m) in notas:
                    t0 = base + warp(o, ferm, pausa); t1 = base + warp(o + d, ferm, pausa)
                    if (o + d) in ferm: t1 += pausa * 0.85     # segura a fermata
                    t1 -= 0.04
                    last = pi == len(A["passes"]) - 1 and abs(o + d - fim) < 1e-6
                    if last: t1 += 2.5                            # acorde final longo
                    eventos.append((t0, 1, ch, m + tr, vel)); eventos.append((t1, 0, ch, m + tr, 0))
        for ch in set(c for v in cfg for (c, *_ ) in v):
            eventos.append((base - 0.01 if base else 0, -1, ch, cfg_prog(cfg, ch), 0))
    eventos.sort(key=lambda e: (e[0], e[1]))
    mf = mido.MidiFile(ticks_per_beat=TPB); tr = mido.MidiTrack(); mf.tracks.append(tr)
    tr.append(mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(A["tempo"])))
    for ch in range(16):
        tr.append(mido.Message("control_change", channel=ch, control=91, value=int(127*A["reverb"])))
        tr.append(mido.Message("control_change", channel=ch, control=93, value=20))
    last = 0
    for (t, kind, ch, a, v) in eventos:
        tick = max(0, int(round(t * TPB))); dt = tick - last; last = tick
        if kind == -1: tr.append(mido.Message("program_change", channel=ch, program=a, time=dt))
        elif kind == 1: tr.append(mido.Message("note_on", channel=ch, note=a, velocity=v, time=dt))
        else: tr.append(mido.Message("note_off", channel=ch, note=a, velocity=0, time=dt))
    tr.append(mido.MetaMessage("end_of_track", time=TPB * 4))
    mf.save(path)

def cfg_prog(cfg, ch):
    for v in cfg:
        for (c, p, *_ ) in v:
            if c == ch: return p
    return 0

if __name__ == "__main__":
    out = sys.argv[1]; arrs = sys.argv[2].split(",") if len(sys.argv) > 2 else list(ARR)
    only = sys.argv[3].split(",") if len(sys.argv) > 3 else list(HINOS)
    for arr in arrs:
        os.makedirs(f"{out}/{arr}", exist_ok=True)
        for h in only:
            mid = f"/tmp/{arr}-{h}.mid"; wav = f"/tmp/{arr}-{h}.wav"; mp3 = f"{out}/{arr}/{h}.mp3"
            midi(HINOS[h], arr, mid)
            subprocess.run(["fluidsynth", "-ni", "-g", "0.9", "-r", "44100", "-R", "1", "-C", "1", "-F", wav, SF, mid], check=True, capture_output=True)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-af", "areverse,silenceremove=start_periods=1:start_threshold=-60dB,areverse,loudnorm=I=-16:TP=-1.5", "-ac", "2", "-b:a", "72k", mp3], check=True)
            os.remove(wav); print(arr, h, round(float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",mp3])),1), "s")
