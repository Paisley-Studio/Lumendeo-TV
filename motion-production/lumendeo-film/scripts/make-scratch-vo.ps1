# Scratch (placeholder) narration using the Windows built-in voice.
# It exists only to lock timing. Replace with a professional recording before release:
# see README "Replacing the voiceover". Runs on Windows only; the WAVs it writes are committed.
param([string]$Voice = "Microsoft David Desktop", [int]$Rate = 0)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$script = Get-Content (Join-Path $root "voiceover/script.json") -Raw | ConvertFrom-Json
$raw = Join-Path $root "voiceover/.scratch-raw"
New-Item -ItemType Directory -Force $raw | Out-Null
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice($Voice)
$s.Rate = $Rate
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(48000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
foreach ($l in $script.lines) {
  $text = if ($l.say) { $l.say } else { $l.text }
  $out = Join-Path $raw ($l.id + ".wav")
  $s.SetOutputToWaveFile($out, $fmt)
  $s.Speak($text)
  $s.SetOutputToNull()
  Write-Host "spoke $($l.id)"
}
$s.Dispose()
