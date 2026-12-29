import { execFile } from 'node:child_process'
import { join, win32 } from 'node:path'
import type { Application } from '../core/adapter.js'

export type Image = { path: string; product: string; description: string; major?: number }
export type Running = { pid: number; parent: number; path: string; ports: number[] }
export type Inventory = { images: Image[]; processes: Running[]; windows?: boolean }

// Static script. Only adapter metadata travels over stdin. No command lines, keys or
// downloaded URLs are collected. Paths returned by the helper stay inside discovery.
const inventoryScript = String.raw`
$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$spec=[Console]::In.ReadToEnd() | ConvertFrom-Json
$paths=@{}
$images=@()
$running=@()
$names=@($spec.names)
function Add-LocalCandidate([string]$file) {
 if($file -notmatch '^[A-Za-z]:[\\/]' -or $file -match '[*?]'){return}
 try {
  $file=[IO.Path]::GetFullPath($file)
  if($names -notcontains [IO.Path]::GetFileName($file)){return}
  $drive=[IO.DriveInfo]::new($file.Substring(0,1))
  if($drive.DriveType -notin 'Fixed','Removable'){return}
  $paths[$file]=$true
 } catch {}
}
function Add-InstallDirectory([string]$dir) {
 if($dir -notmatch '^[a-z]:[\\/]'){return}
 foreach($name in $names){Add-LocalCandidate ([IO.Path]::Combine($dir,$name))}
}
function Add-RegisteredIcon([string]$value) {
 if($value -match '^\s*"?([a-z]:[\\/][^"]+?\.exe)"?\s*(,\s*-?\d+)?\s*$'){Add-LocalCandidate $Matches[1]}
}
function Test-ImageFile([string]$file) {
 $stream=$null
 try {
  if(![IO.File]::Exists($file) -or ([IO.File]::GetAttributes($file) -band [IO.FileAttributes]::ReparsePoint)){return $false}
  $stream=[IO.File]::Open($file,'Open','Read','ReadWrite, Delete')
  $r=[IO.BinaryReader]::new($stream)
  if($stream.Length -lt 256 -or $r.ReadUInt16() -ne 0x5a4d){return $false}
  $stream.Position=60
  $stream.Position=$r.ReadUInt32()
  if($r.ReadUInt32() -ne 0x4550){return $false}
  $stream.Position+=18
  $flags=$r.ReadUInt16()
  return (($flags -band 2) -ne 0 -and ($flags -band 0x2000) -eq 0)
 } catch {return $false} finally {if($stream){$stream.Dispose()}}
}
$processNames=@($names)+@($spec.engines)
$filter=($processNames | ForEach-Object {"Name='"+$_+"'"}) -join ' OR '
if($filter){
 $running=@(Get-CimInstance -ClassName Win32_Process -Filter $filter -Property Name,ProcessId,ParentProcessId,ExecutablePath | Where-Object {$_.ExecutablePath -match '^[a-z]:[\\/]'})
}
$ports=@{}
if($running.Count){
 $owners=($running | ForEach-Object { 'OwningProcess='+[int]$_.ProcessId }) -join ' OR '
 $where="State=2 AND (LocalAddress='127.0.0.1' OR LocalAddress='0.0.0.0') AND ("+$owners+")"
 $listeners=Get-CimInstance -Namespace 'root/StandardCimv2' -ClassName MSFT_NetTCPConnection -Filter $where -Property OwningProcess,LocalPort,LocalAddress
 foreach($tcp in $listeners){
   $key=[string]$tcp.OwningProcess
   $ports[$key]=@($ports[$key])+@([int]$tcp.LocalPort)
 }
}
$processes=@(foreach($p in $running){
 if($names -contains $p.Name){Add-LocalCandidate $p.ExecutablePath}
 [PSCustomObject]@{pid=[int]$p.ProcessId;parent=[int]$p.ParentProcessId;path=$p.ExecutablePath;ports=@($ports[[string]$p.ProcessId] | Where-Object {$_})}
})
if(!$spec.liveOnly){
 $roots=@($env:ProgramFiles,[Environment]::GetEnvironmentVariable('ProgramFiles(x86)'),$env:LOCALAPPDATA)
 if($env:LOCALAPPDATA){$roots+=[IO.Path]::Combine($env:LOCALAPPDATA,'Programs')}
 foreach($root in $roots){if($root){foreach($file in $spec.files){Add-LocalCandidate ([IO.Path]::Combine($root,$file))}}}
 foreach($root in $env:PATH.Split(';')){if($root -match '^[a-z]:[\\/]'){foreach($file in $spec.search){Add-LocalCandidate ([IO.Path]::Combine($root,$file))}}}
 foreach($hive in [Microsoft.Win32.Registry]::CurrentUser,[Microsoft.Win32.Registry]::LocalMachine){
  foreach($prefix in 'Software','Software\WOW6432Node'){
   $win=$prefix+'\Microsoft\Windows\CurrentVersion'
   foreach($name in $names){
    $key=$hive.OpenSubKey($win+'\App Paths\'+$name)
    if($key){Add-RegisteredIcon $key.GetValue('');$key.Dispose()}
   }
   foreach($id in $spec.ids){
    $key=$hive.OpenSubKey($prefix+'\'+$id+'\Capabilities')
    if($key){Add-RegisteredIcon $key.GetValue('ApplicationIcon');$key.Dispose()}
   }
   $reg=$hive.OpenSubKey($win+'\Uninstall')
   if(!$reg){continue}
   foreach($sub in $reg.GetSubKeyNames()){
    $key=$reg.OpenSubKey($sub)
    if(!$key){continue}
    $title=[string]$key.GetValue('DisplayName')
    $title=($title -replace '\s+v?\d+[.].*$','') -replace '[-_ ]',''
    if($spec.products -contains $title){
      Add-InstallDirectory ([string]$key.GetValue('InstallLocation')).Trim('"')
      Add-RegisteredIcon $key.GetValue('DisplayIcon')
    }
    $key.Dispose()
   }
   $reg.Dispose()
  }
 }
}
foreach($file in $paths.Keys){
 if(Test-ImageFile $file){
   $v=[Diagnostics.FileVersionInfo]::GetVersionInfo($file)
   $images+=[PSCustomObject]@{path=$file;product=[string]$v.ProductName;description=[string]$v.FileDescription;major=[int]$v.ProductMajorPart}
 }
}
[PSCustomObject]@{images=$images;processes=$processes}|ConvertTo-Json -Depth 5 -Compress
`
const empty = (): Inventory => ({ images: [], processes: [] })
const unique = (v: string[]) => [...new Set(v)]
async function inspect(apps: Application[], liveOnly = false): Promise<Inventory> {
  if (process.platform !== 'win32') return { ...empty(), windows: false }
  if (!process.env.SystemRoot || !apps.length) return empty()
  const exe = join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
  const files = unique(apps.flatMap((a) => a.files))
  const names = unique(files.map((file) => win32.basename(file)))
  const engines = unique(apps.flatMap((a) => a.engines ?? []))
  if (![...names, ...engines].every((n) => /^[a-z0-9 _.-]+\.exe$/i.test(n))) return empty()
  const spec = {
    files,
    names,
    engines,
    liveOnly,
    products: apps.map((a) => a.name),
    ids: apps.flatMap((a) => (a.configId ? [a.configId] : [])),
    search: apps.filter((a) => a.searchPath).map((a) => win32.basename(a.files[0])),
  }
  return new Promise((resolve) => {
    const child = execFile(
      exe,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', inventoryScript],
      { windowsHide: true, timeout: 12000, maxBuffer: 256 * 1024, encoding: 'utf8' },
      (err, out) => {
        if (!err)
          try {
            const result = JSON.parse(out)
            if (Array.isArray(result.images) && Array.isArray(result.processes))
              return resolve(result)
          } catch {}
        resolve(empty())
      },
    )
    child.stdin?.on('error', () => {})
    child.stdin?.end(JSON.stringify(spec))
  })
}
export const localSystem = { inspect }
