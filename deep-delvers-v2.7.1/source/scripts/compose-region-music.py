#!/usr/bin/env python3
"""Reproducible, newly composed regional scores for Deep Delvers.

No recordings, soundfonts, melodies or samples from Minecraft are used. Each
score has its own authored motif, progression, meter and instrumentation. The
32-bar form develops A/A'/B/A'' phrases; notes and room tails wrap around the
loop boundary instead of leaving silence. Requires numpy and ffmpeg.
"""
from pathlib import Path
import argparse
import hashlib
import json
import math
import subprocess
import tempfile
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/assets/soundtrack"
SR = 44100

# Motifs are scale-relative, with rests (-1) and deliberate rhythmic variation.
SCORES = [
    dict(id="trail", title="陶片里的春天", english="Spring in the Potsherds", bpm=76, meter=4, key=50, scale=[0,2,4,7,9], lead="flute", arp="harp", chords=[0,3,1,4,0,2,3,0], motif=[2,-1,4,3,1,-1,0,2,4,3,-1,1,2,0,-1,0], color="green", icon="book", mood="古迹废墟 · 木笛与拨弦", seed=1101),
    dict(id="mineshaft", title="铁轨尽头的灯", english="The Last Lantern on the Rails", bpm=80, meter=4, key=45, scale=[0,2,3,5,7,9,10], lead="felt", arp="wood", chords=[0,3,5,4,0,2,3,0], motif=[0,-1,2,4,3,1,-1,0,4,-1,5,3,2,-1,1,0], color="amber", icon="lantern", mood="废弃矿井 · 毛毡琴与木音", seed=1102),
    dict(id="trial", title="铜墙回廊", english="Copper Arcades", bpm=84, meter=4, key=48, scale=[0,2,3,5,7,8,10], lead="mallet", arp="harp", chords=[0,5,3,4,0,2,5,0], motif=[0,2,4,-1,5,4,2,-1,1,3,-1,5,4,2,1,0], color="copper", icon="sword", mood="试炼密室 · 铜钟与弦乐", seed=1103),
    dict(id="stronghold", title="守门人的藏书", english="The Gatekeeper's Library", bpm=72, meter=4, key=43, scale=[0,2,3,5,7,8,10], lead="clarinet", arp="felt", chords=[0,3,5,2,0,4,3,0], motif=[4,-1,3,2,1,0,-1,2,3,5,-1,4,2,1,-1,0], color="green", icon="book", mood="地下要塞 · 单簧管与室内弦乐", seed=1104),
    dict(id="geode", title="紫晶的潮汐", english="Tides Inside Amethyst", bpm=78, meter=4, key=54, scale=[0,2,4,7,9], lead="celesta", arp="harp", chords=[0,2,3,1,0,4,3,0], motif=[0,3,-1,4,2,-1,1,3,4,6,-1,5,3,1,-1,0], color="violet", icon="crystal", mood="紫晶洞 · 钟琴与闪烁泛音", seed=1105),
    dict(id="dungeon", title="苔石之间", english="Between the Mossy Stones", bpm=74, meter=4, key=41, scale=[0,2,3,5,7,8,10], lead="felt", arp="mallet", chords=[0,5,3,1,0,4,5,0], motif=[0,-1,1,3,-1,2,0,-1,4,3,-1,1,2,-1,1,0], color="copper", icon="cave", mood="地牢 · 低音琴与幽远弦乐", seed=1106),
    dict(id="ancient", title="沉睡之城", english="A City Asleep", bpm=68, meter=4, key=42, scale=[0,2,3,5,7,9,10], lead="celesta", arp="felt", chords=[0,3,1,5,0,2,4,0], motif=[0,-1,-1,4,2,-1,1,-1,3,-1,5,4,-1,2,1,0], color="cyan", icon="portal", mood="远古城市 · 远钟与低弦", seed=1107),
    dict(id="deep", title="岩层之下", english="Beneath the Strata", bpm=70, meter=4, key=40, scale=[0,2,3,5,7,8,10], lead="clarinet", arp="felt", chords=[0,5,2,3,0,4,1,0], motif=[0,-1,2,-1,3,1,-1,0,4,-1,3,5,2,-1,1,0], color="cyan", icon="cave", mood="深层矿洞 · 低音木管与石室回声", seed=1108),
    dict(id="lush", title="地下花园", english="The Garden Below", bpm=82, meter=4, key=53, scale=[0,2,4,5,7,9,11], lead="flute", arp="harp", chords=[0,3,5,4,0,1,4,0], motif=[0,2,4,-1,5,4,3,-1,2,4,6,5,3,-1,1,0], color="green", icon="book", mood="繁茂洞穴 · 木笛与竖琴", seed=1109),
    dict(id="dripstone", title="滴水的刻度", english="Measures of Falling Water", bpm=75, meter=4, key=49, scale=[0,2,3,5,7,9,10], lead="wood", arp="celesta", chords=[0,3,4,1,0,5,3,0], motif=[0,-1,3,2,-1,5,4,-1,2,1,-1,3,4,-1,1,0], color="amber", icon="cave", mood="溶洞 · 木质马林巴与水钟", seed=1110),
    dict(id="nether", title="余烬长路", english="The Long Ember Road", bpm=78, meter=4, key=38, scale=[0,1,3,5,7,8,10], lead="clarinet", arp="mallet", chords=[0,3,1,4,0,5,2,0], motif=[0,-1,1,3,4,-1,2,1,0,-1,4,5,3,2,-1,0], color="copper", icon="portal", mood="下界荒地 · 暗弦与低鼓", seed=1111),
    dict(id="warped", title="诡谲的蓝光", english="Blue Light Between Roots", bpm=74, meter=4, key=51, scale=[0,2,4,6,7,9,11], lead="celesta", arp="felt", chords=[0,1,4,3,0,5,2,0], motif=[0,3,-1,5,4,2,-1,1,6,4,3,-1,2,1,-1,0], color="cyan", icon="crystal", mood="诡异森林 · 玻璃琴与悬浮和声", seed=1112),
    dict(id="crimson", title="绯红根脉", english="Crimson Rootways", bpm=83, meter=4, key=44, scale=[0,2,3,5,7,8,10], lead="wood", arp="harp", chords=[0,3,5,1,0,4,2,0], motif=[0,2,-1,3,5,3,-1,1,4,2,1,-1,3,2,-1,0], color="copper", icon="portal", mood="绯红森林 · 木音与温暖暗弦", seed=1113),
    dict(id="soul", title="灵魂沙上的风", english="Wind Across Soul Sand", bpm=66, meter=4, key=39, scale=[0,2,3,5,7,8,10], lead="flute", arp="celesta", chords=[0,5,3,2,0,1,4,0], motif=[0,-1,-1,3,2,-1,1,-1,4,-1,5,3,-1,2,1,0], color="cyan", icon="cave", mood="灵魂沙峡谷 · 气息木笛与远钟", seed=1114),
    dict(id="basalt", title="玄武岩的脉搏", english="Basalt Pulse", bpm=84, meter=4, key=36, scale=[0,2,3,5,7,9,10], lead="mallet", arp="wood", chords=[0,3,1,5,0,4,3,0], motif=[0,0,3,-1,4,2,1,-1,3,5,-1,4,2,1,-1,0], color="amber", icon="cave", mood="玄武岩三角洲 · 石音与柔和脉冲", seed=1115),
    dict(id="end", title="岛屿之间的星海", english="Stars Between the Islands", bpm=70, meter=4, key=47, scale=[0,2,4,7,9], lead="felt", arp="celesta", chords=[0,2,4,1,0,3,2,0], motif=[0,-1,4,3,-1,2,1,-1,5,4,-1,6,3,2,-1,0], color="violet", icon="portal", mood="末地 · 空间钢琴与透明弦乐", seed=1116),
]


def degree(scale, n, key):
    return key + scale[n % len(scale)] + 12 * (n // len(scale))


def render(score):
    beat = 60 / score["bpm"]
    bar = beat * score["meter"]
    duration = bar * 32
    length = round(duration * SR)
    bus = np.zeros((length, 2), dtype=np.float32)
    rng = np.random.default_rng(score["seed"])
    scale, key = score["scale"], score["key"]

    def add(signal, start, gain, pan=0):
        start = round(start * SR) % length
        # Constant-power stereo placement, with tails folded into the next loop.
        gains = (math.cos((pan + 1) * math.pi / 4), math.sin((pan + 1) * math.pi / 4))
        index = 0
        while index < len(signal):
            count = min(len(signal) - index, length - start)
            for channel in range(2):
                bus[start:start+count, channel] += signal[index:index+count] * (gain * gains[channel])
            index += count
            start = 0

    def note(midi, start, length_beats, instrument, gain, pan=0):
        dur = max(.1, length_beats * beat)
        tail = 2.4 if instrument in ("felt", "harp", "celesta") else .6
        t = np.arange(round((dur + tail) * SR), dtype=np.float32) / SR
        freq = 440 * 2 ** ((midi - 69) / 12)
        phase = 2 * np.pi * freq * t
        if instrument == "felt":
            signal = (np.sin(phase + .6 * np.sin(phase) * np.exp(-8*t)) + .24*np.sin(phase*2.002)*np.exp(-2*t) + .065*np.sin(phase*3.01)*np.exp(-4*t))
            envelope = (1-np.exp(-180*t)) * np.exp(-t/(dur*.55+1.1))
        elif instrument in ("celesta", "mallet"):
            bright = instrument == "celesta"
            signal = np.sin(phase) + .35*np.sin(phase*(2.003 if bright else 2.76))*np.exp(-t*3) + .11*np.sin(phase*(4.008 if bright else 5.4))*np.exp(-t*6)
            envelope = (1-np.exp(-260*t)) * np.exp(-t/(dur*.35+(.9 if bright else .45)))
        elif instrument in ("harp", "wood"):
            signal = np.sin(phase) + .32*np.sin(phase*2)*np.exp(-3*t) + .15*np.sin(phase*3)*np.exp(-5*t) + .04*np.sin(phase*5)*np.exp(-9*t)
            envelope = (1-np.exp(-160*t))*np.exp(-t/(dur*.3+(.7 if instrument == "harp" else .35)))
        elif instrument == "bass":
            signal = np.sin(phase) + .14*np.sin(phase*2)
            envelope = np.minimum(t/.15,1) * np.minimum(np.maximum(dur+.5-t,0)/.5,1)
        elif instrument == "strings":
            signal = np.zeros_like(t)
            for harmonic, level in [(1,1),(2,.22),(3,.1),(4,.045)]:
                signal += level * (np.sin(phase*harmonic*1.001 + .018*np.sin(t*5)) + np.sin(phase*harmonic*.999 - .018*np.sin(t*4.7))) * .5
            envelope = np.minimum(t/.65,1)*np.minimum(np.maximum(dur+.6-t,0)/.8,1)
        else:
            vibrato = .013 * np.sin(t*2*np.pi*4.8) * np.minimum(t,1)
            signal = np.sin(phase+vibrato)
            if instrument == "clarinet":
                signal += .23*np.sin(phase*3+vibrato) + .075*np.sin(phase*5)
            else:
                signal += .1*np.sin(phase*2) + .025*np.sin(phase*3)
            envelope = np.minimum(t/.12,1)*np.minimum(np.maximum(dur+.45-t,0)/.45,1)
        # Soft envelope terminates every note continuously, including long tails.
        envelope *= np.minimum(np.maximum((dur+tail)-t,0)/.16,1)
        add(np.asarray(signal*envelope, dtype=np.float32), start, gain, pan)

    for b in range(32):
        section = b // 8
        chord = score["chords"][b % 8]
        chord_notes = [degree(scale, chord+i, key) for i in (0,2,4)]
        amplitude = (.86, 1, .88, 1.04)[section]
        # Four-bar harmonic phrases; low strings breathe rather than pulse.
        for j, pitch in enumerate(chord_notes):
            note(pitch, b*bar, 3.45, "strings", .043*amplitude, [-.55,.0,.55][j])
        note(chord_notes[0]-12, b*bar, 3.1, "bass", .09*amplitude, -.1)
        pattern = ([0,2,1,2], [0,1,2,1], [0,2,1], [0,1,2,1])[section]
        for step in range(score["meter"]*2):
            if (b+step+score["seed"])%7==0:
                continue
            pitch = chord_notes[pattern[step%len(pattern)]] + 12
            note(pitch, b*bar+step*beat/2, .65, score["arp"], .055*amplitude, -.32 + .12*(step%3))
        # Each 8-bar section changes register, response, density and harmony.
        for slot in range(4):
            motif_index = (b%4)*4+slot
            d = score["motif"][motif_index]
            if d < 0:
                continue
            if section == 2:
                d = (len(scale)-1-d%len(scale)) + (len(scale) if b%2==0 else 0)
            elif section == 3 and slot == 3:
                d = (d+2)%len(scale)
            pitch = degree(scale, d, key+12)
            start = b*bar + (slot+.07*(slot%2))*beat
            note(pitch, start, 1.15 if slot==3 else .8, score["lead"], .13*amplitude, .23)
            if section in (1,3) and slot in (1,3) and b%2:
                note(degree(scale, d-2, key+12), start+beat*.38, .7, "felt", .045, -.48)
        # Sparse low percussion for mineral/Nether scores, never a danger stinger.
        if score["id"] in ("trial","mineshaft","dungeon","basalt","nether","crimson"):
            for pulse in (0,2):
                t=np.arange(round(.45*SR),dtype=np.float32)/SR
                drum=np.sin(2*np.pi*(55*t+1.7*(1-np.exp(-t*22))))*np.exp(-t*12)*(1-np.exp(-t*250))
                add(drum,b*bar+pulse*beat,.085 if section!=2 else .045,-.12)
                if pulse==2:
                    noise=rng.standard_normal(round(.18*SR)).astype(np.float32)
                    noise=np.convolve(noise,np.ones(9,dtype=np.float32)/9,mode="same")
                    noise*=np.exp(-np.arange(len(noise))/SR*30)*np.minimum(np.arange(len(noise))/(SR*.008),1)
                    add(noise,b*bar+(pulse+.5)*beat,.025,.45)

    # Circular, cross-fed room reflections preserve both stereo image and loop tails.
    dry=bus.copy()
    for delay,amount in [(.139,.11),(.251,.085),(.397,.065),(.577,.048),(.811,.035),(1.129,.025),(1.487,.018)]:
        bus += np.roll(dry[:,::-1] if round(delay*1000)%2 else dry,round(delay*SR),axis=0)*amount
    bus -= bus.mean(axis=0,keepdims=True)
    peak=float(np.max(np.abs(bus)))
    bus *= .67/max(peak,.001)
    # Low crest-factor limiting only catches summed transients, retaining soft dynamics.
    bus=np.tanh(bus*1.2)/1.2
    OUT.mkdir(parents=True,exist_ok=True)
    filename=f"original-{score['id']}.mp3"
    with tempfile.TemporaryDirectory(prefix="dd-score-") as tmp:
        wav=Path(tmp)/"score.wav"
        with wave.open(str(wav),"wb") as output:
            output.setnchannels(2);output.setsampwidth(2);output.setframerate(SR)
            output.writeframes((np.clip(bus,-1,1)*32767).astype("<i2").tobytes())
        subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-i",str(wav),"-codec:a","libmp3lame","-b:a","160k","-write_xing","1","-metadata",f"title={score['english']}","-metadata","artist=Deep Delvers Original Scores",str(OUT/filename)],check=True)
    entry={**score,"file":filename,"duration":round(duration,5),"bars":32,"sampleRate":SR,"peak":round(float(np.max(np.abs(bus))),6),"rms":round(float(np.sqrt(np.mean(bus**2))),6),"loopBoundaryDelta":round(float(np.max(np.abs(bus[-1]-bus[0]))),7),"sha256":hashlib.sha256((OUT/filename).read_bytes()).hexdigest()}
    print(f"{filename}: {duration:.2f}s, {entry['rms']:.4f} RMS, {entry['loopBoundaryDelta']:.7f} loop delta",flush=True)
    return entry


def main():
    parser=argparse.ArgumentParser();parser.add_argument("--only");args=parser.parse_args()
    selected=[s for s in SCORES if not args.only or s["id"]==args.only]
    result=[render(score) for score in selected]
    path=OUT/"original-scores.json"
    if args.only and path.exists():
        existing=json.loads(path.read_text());result=[s for s in existing if s["id"]!=args.only]+result
    path.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")


if __name__=="__main__":
    main()
