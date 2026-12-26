param(
  [Parameter(Mandatory = $true)][string]$OutputPath,
  [int]$Rate = 0,
  [string]$Voice = ""
)

Add-Type -AssemblyName System.Speech
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
$text = [Console]::In.ReadToEnd()
if ([string]::IsNullOrWhiteSpace($text)) { exit 2 }

$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  if ($Voice) {
    try { $synth.SelectVoice($Voice) } catch { }
  }
  if ($Rate -lt -10) { $Rate = -10 }
  if ($Rate -gt 10) { $Rate = 10 }
  $synth.Rate = $Rate
  $synth.SetOutputToWaveFile($OutputPath)
  $synth.Speak($text)
} finally {
  $synth.Dispose()
}
