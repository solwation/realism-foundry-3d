#!/usr/bin/env bash
# Read UTF-8 dialogue from stdin and an explicitly supplied local Piper model,
# or process a WAV that the caller has permission to use.
set -euo pipefail
if [[ ${1-} == --batch ]]; then
  shift
  exec node "$(dirname "$0")/voice-batch.js" "$@"
fi
[[ $# == 2 && $2 == *.mp3 && ! -e $2 ]] || { echo 'Usage: voice.sh input.onnx|input.wav new.mp3' >&2; exit 2; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
source_file=$1
case "$1" in
  *.onnx)
    piper --model "$1" --noise_scale 0.49 --noise_w 0.43 --length_scale 0.96 \
      --sentence_silence 0.15 --output_file "$tmp/take.wav"
    source_file=$tmp/take.wav ;;
  *.wav) ;;
  *) exit 2 ;;
esac
ffmpeg -v error -n -f wav -i "$source_file" -vn -ac 1 -ar 24000 -af \
  'highpass=f=82,acompressor=ratio=2,loudnorm=I=-19:TP=-2:LRA=7' -c:a libmp3lame -b:a 64k "$2"
ffmpeg -hide_banner -i "$2" -af ebur128=peak=true -f null - 2>&1 | tail -12
