# Dry browser playback at 48 kHz · #463

Eight of 44 settings exceeded the existing upper guardrails for Lunden effects (mean RMS ×1.03 or mean peak ×1.10). The table gives raw levels before any listening normalization. Each cell has the mean full-slot RMS followed by the mean absolute peak, relative to full scale. The two right columns give RMS changes from Lunden at 48 kHz in dB. Rounding is for display.

## Reproduction

- Lunden 9f1a3d001, Foundry 61bb7af and the gain changes for #463. Node 24.18.1, Chromium 161.0.8219.4, mono OfflineAudioContext. Use identical slot lengths for the original effects at both rates. Load Foundry float samples into an AudioBuffer at their native 24 kHz and play once into the 48 kHz context.
- Use default pitch, 4 s purrs and the listed settings. Use seeds 1–16 for short effects, 1–4 for appliances and 6 s brewing. Measure appliance loops from 2 to 20 s to exclude startup fades. Schedule the toaster tick every half second from 0.5 s. For Lunden use Mulberry32 seeded by the trial number for choices and offsets, and another instance seeded by 200 plus the trial number for the two seconds of uniform noise at each rate.
- Bypass master, room, occlusion, panning, distance and voice caps. Keep the original voice and appliance gains already represented in Foundry. Compare footsteps and pony sounds before their application gain per the recipes. Use the same envelope lengths including trailing silence. Average per-render RMS and absolute peak separately across trials.
- The reference rate matters because filtering broadband noise retains less power at a higher source rate. Browser playback of the same Foundry buffer largely retains its RMS. Deliberate changes in the shape of the sounds in #414 and #415 also change individual peaks. No attempt was made to force them to match the older synthesizer. Preserved the shape by multiplying each affected signal by a constant. For seeds 1, 7 and 13 all sample differences after accounting for the multiplier were below 0.000001. The 36 unmodified settings plus default boards were byte-identical at seed 7, so their playback measurements carry over.
- Additional checks with 64 seeds at 48 kHz gave RMS differences of +1.29 dB (snort), +0.31 dB (tearing grass), +0.15 dB (wet wings), −0.42 dB (dry wings), −0.21 dB (snow) before the correction. With eight seeds the hood was +1.08 dB, and a full 18 s brew went from +0.61 dB to −0.20 dB.
- Paired WAVs use only original Foundry samples at seed 7. Both compilations are RMS 0.04 overall, with 250 ms gaps. Ordinary, kitten, rasp and trill purrs start at 0, 4.25, 8.5 and 12.75 s. Pony snort and tearing grass start at 17 and 17.8 s. The hood excerpt at 18.21 s uses seconds 2–4 with 10 ms fades. Brewing starts at 20.46 s. Overall matching preserves relative balance within each compilation. Levels below describe the actual gain changes.
- No listening by ear, hardware output, in-scene distance or assessment of species realism is implied by these measurements.

## Measurements

| Setting | Lunden 24 | Lunden 48 | Foundry before 48 | Foundry after 48 | Before dB | After dB |
|---|---|---|---|---|---:|---:|
| step-wood | 0.033857 0.175536 | 0.033567 0.168592 | 0.030325 0.155926 | 0.030325 0.155926 | -0.88 | -0.88 |
| step-hard | 0.031252 0.185881 | 0.030971 0.177666 | 0.028099 0.171198 | 0.028099 0.171198 | -0.85 | -0.85 |
| step-grass | 0.015117 0.078168 | 0.014830 0.071307 | 0.013576 0.071064 | 0.013576 0.071064 | -0.77 | -0.77 |
| step-gravel | 0.019448 0.126590 | 0.018586 0.112416 | 0.017533 0.112446 | 0.017533 0.112446 | -0.51 | -0.51 |
| step-snow | 0.013503 0.105449 | 0.012133 0.083349 | 0.011816 0.089750 | 0.011816 0.089750 | -0.23 | -0.23 |
| step-snowCold | 0.014702 0.104194 | 0.013746 0.094247 | 0.012985 0.092607 | 0.012985 0.092607 | -0.49 | -0.49 |
| step-wet | 0.030107 0.214588 | 0.027839 0.186560 | 0.026543 0.189301 | 0.026543 0.189301 | -0.41 | -0.41 |
| step-stair | 0.045111 0.216441 | 0.045059 0.215151 | 0.040608 0.198675 | 0.040608 0.198675 | -0.90 | -0.90 |
| step-leaves | 0.014208 0.120672 | 0.012591 0.107484 | 0.012164 0.099717 | 0.012164 0.099717 | -0.30 | -0.30 |
| **pony-snort** | 0.021004 0.243755 | 0.015840 0.203319 | 0.018160 0.194905 | 0.016017 0.171906 | 1.19 | 0.10 |
| pony-nicker | 0.012475 0.099654 | 0.012015 0.092846 | 0.011343 0.071765 | 0.011343 0.071765 | -0.50 | -0.50 |
| pony-whinny | 0.010234 0.101208 | 0.010097 0.097212 | 0.009334 0.080257 | 0.009334 0.080257 | -0.68 | -0.68 |
| pony-step | 0.076102 0.452673 | 0.075222 0.444000 | 0.060872 0.424380 | 0.060872 0.424380 | -1.84 | -1.84 |
| pony-shuffle | 0.026880 0.190348 | 0.026082 0.174051 | 0.024160 0.173098 | 0.024160 0.173098 | -0.67 | -0.67 |
| **pony-tear** | 0.012270 0.113601 | 0.009197 0.087813 | 0.009600 0.092188 | 0.009120 0.087579 | 0.37 | -0.07 |
| cat-meow-ordinary | 0.031377 0.184566 | 0.031482 0.184592 | 0.029448 0.152836 | 0.029448 0.152836 | -0.58 | -0.58 |
| **cat-purr-ordinary** | 0.033924 0.260110 | 0.024430 0.186624 | 0.029909 0.097632 | 0.023927 0.078105 | 1.76 | -0.18 |
| cat-meow-kitten | 0.015960 0.127059 | 0.016110 0.127508 | 0.013984 0.074856 | 0.013984 0.074856 | -1.23 | -1.23 |
| **cat-purr-kitten** | 0.026197 0.206806 | 0.018658 0.146319 | 0.022913 0.077523 | 0.018331 0.062018 | 1.78 | -0.15 |
| cat-meow-rasp | 0.048313 0.284753 | 0.048162 0.279606 | 0.044612 0.251194 | 0.044612 0.251194 | -0.67 | -0.67 |
| **cat-purr-rasp** | 0.064920 0.501662 | 0.046258 0.361408 | 0.054872 0.272544 | 0.043898 0.218035 | 1.48 | -0.45 |
| cat-meow-trill | 0.009983 0.070063 | 0.010021 0.070249 | 0.007225 0.051502 | 0.007225 0.051502 | -2.84 | -2.84 |
| **cat-purr-trill** | 0.034155 0.260110 | 0.024754 0.186624 | 0.030329 0.124424 | 0.024264 0.099539 | 1.76 | -0.17 |
| cat-chatter | 0.026525 0.436463 | 0.020201 0.351330 | 0.017304 0.166209 | 0.017304 0.166209 | -1.34 | -1.34 |
| cat-hiss | 0.052734 0.531192 | 0.053516 0.550014 | 0.025794 0.136269 | 0.025794 0.136269 | -6.34 | -6.34 |
| duck-call-female | 0.006854 0.066353 | 0.006392 0.064726 | 0.006052 0.035245 | 0.006052 0.035245 | -0.48 | -0.48 |
| duck-wings-true | 0.008645 0.094731 | 0.006979 0.077509 | 0.007092 0.073203 | 0.007092 0.073203 | 0.14 | 0.14 |
| duck-call-male | 0.003961 0.048096 | 0.003476 0.038962 | 0.003221 0.029245 | 0.003221 0.029245 | -0.66 | -0.66 |
| duck-wings-false | 0.007418 0.070112 | 0.006214 0.057939 | 0.005891 0.058036 | 0.005891 0.058036 | -0.46 | -0.46 |
| kitchen-cue-oven-open | 0.009849 0.161471 | 0.009760 0.154917 | 0.008895 0.146814 | 0.008895 0.146814 | -0.81 | -0.81 |
| kitchen-cue-oven-shut | 0.009849 0.161471 | 0.009760 0.154917 | 0.008897 0.146814 | 0.008897 0.146814 | -0.80 | -0.80 |
| kitchen-cue-microwave-open | 0.009412 0.331186 | 0.009452 0.345382 | 0.004322 0.151123 | 0.004322 0.151123 | -6.80 | -6.80 |
| kitchen-cue-microwave-shut | 0.009448 0.335857 | 0.009445 0.340152 | 0.004384 0.152066 | 0.004384 0.152066 | -6.67 | -6.67 |
| kitchen-cue-toaster-down | 0.010992 0.353722 | 0.010994 0.441140 | 0.006152 0.155568 | 0.006152 0.155568 | -5.04 | -5.04 |
| kitchen-cue-toaster-pop | 0.011970 0.183824 | 0.011580 0.152596 | 0.010208 0.137005 | 0.010208 0.137005 | -1.10 | -1.10 |
| kitchen-cue-fridge-beep | 0.003607 0.029786 | 0.003659 0.029045 | 0.003332 0.028635 | 0.003332 0.028635 | -0.81 | -0.81 |
| kitchen-cue-fryer-beep | 0.008441 0.048768 | 0.008667 0.048703 | 0.007400 0.047263 | 0.007400 0.047263 | -1.37 | -1.37 |
| kitchen-cue-microwave-ding | 0.012173 0.071490 | 0.012173 0.071835 | 0.010829 0.063144 | 0.010829 0.063144 | -1.02 | -1.02 |
| **kitchen-hood** | 0.019758 0.073656 | 0.014015 0.059431 | 0.015891 0.069020 | 0.013904 0.060393 | 1.09 | -0.07 |
| kitchen-hob | 0.007195 0.014505 | 0.007148 0.013516 | 0.005714 0.011835 | 0.005714 0.011835 | -1.94 | -1.94 |
| kitchen-toaster | 0.001557 0.045415 | 0.001327 0.053196 | 0.001147 0.031769 | 0.001147 0.031769 | -1.26 | -1.26 |
| kitchen-microwave | 0.012444 0.026034 | 0.012440 0.026026 | 0.011139 0.023321 | 0.011139 0.023321 | -0.96 | -0.96 |
| kitchen-dishwasher | 0.018391 0.081659 | 0.016897 0.067909 | 0.016388 0.070943 | 0.016388 0.070943 | -0.27 | -0.27 |
| **brew-6** | 0.011813 0.090035 | 0.009035 0.090665 | 0.009785 0.070123 | 0.008908 0.063843 | 0.69 | -0.12 |
