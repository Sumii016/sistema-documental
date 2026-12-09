<#
  preparar-escaneos.ps1  -  Prepara el servidor del SGD para recibir escaneos de las impresoras.
  Se corre UNA sola vez, en PowerShell como ADMINISTRADOR, en el servidor del SGD.

  Hace:
    1. Un usuario de Windows solo para escanear (la contraseña se escribe al correr: no queda en ningún archivo)
    2. La carpeta de escaneos, con permisos mínimos:
         - el usuario de las impresoras: escribe
         - el servicio SGD-API: lee y borra (para importar)
         - administradores y SYSTEM
         - nadie más
    3. La comparte en la red con ese usuario
    4. Abre el firewall (puerto 445) SOLO para los rangos de IP que se indiquen
    5. Muestra los datos que van en cada impresora y en la configuración del SGD

  Ejemplo:
    .\preparar-escaneos.ps1 -Rangos 10.10.20.0/24,10.10.30.0/24

  Se puede volver a correr: lo que ya existe no se duplica (para agregar rangos nuevos, por ejemplo).
#>
[CmdletBinding()]
param(
  # rangos de IP de las impresoras (o de las sucursales). Obligatorio: nunca se abre a "cualquiera"
  [Parameter(Mandatory = $true)][string[]]$Rangos,
  [string]$Carpeta = 'C:\SGD\escaneos',
  [string]$Recurso = 'escaneos',
  [string]$Usuario = 'escaner-sgd',
  [string]$Servicio = 'SGD-API'
)

$ErrorActionPreference = 'Stop'

# --- 0. ¿Es administrador? ---
$esAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
  ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $esAdmin) { throw 'Abre PowerShell como ADMINISTRADOR y vuelve a correr el script.' }

# --- 1. Usuario solo para escanear ---
if (Get-LocalUser -Name $Usuario -ErrorAction SilentlyContinue) {
  Write-Host "1. El usuario $Usuario ya existe (no se cambia su contraseña)." -ForegroundColor Yellow
} else {
  $clave = Read-Host -AsSecureString "1. Escribe una contraseña LARGA para $Usuario (guárdala en el gestor de contraseñas de TI)"
  New-LocalUser -Name $Usuario -Password $clave -Description 'Solo deja escaneos para el SGD' `
    -PasswordNeverExpires -UserMayNotChangePassword | Out-Null
  Write-Host "1. Usuario $Usuario creado." -ForegroundColor Green
}

# --- 2. Carpeta y permisos mínimos ---
New-Item -ItemType Directory -Force $Carpeta | Out-Null

# cuenta con la que corre el SGD (necesita leer y borrar lo que llega)
$cuenta = (Get-CimInstance Win32_Service -Filter "Name='$Servicio'").StartName
if (-not $cuenta) { throw "No se encontró el servicio $Servicio." }
if ($cuenta -in @('LocalSystem', 'NT AUTHORITY\SYSTEM')) { $cuenta = '*S-1-5-18' } # SYSTEM
if ($cuenta -like '.\*') { $cuenta = "$env:COMPUTERNAME\$($cuenta.Substring(2))" }

# *S-1-5-32-544 = Administradores, *S-1-5-18 = SYSTEM (funciona con Windows en español o en inglés)
icacls $Carpeta /inheritance:r /grant:r `
  '*S-1-5-32-544:(OI)(CI)F' `
  '*S-1-5-18:(OI)(CI)F' `
  "${env:COMPUTERNAME}\${Usuario}:(OI)(CI)M" `
  "${cuenta}:(OI)(CI)M" | Out-Null
Write-Host "2. Carpeta $Carpeta lista. Permisos: administradores, SYSTEM, $Usuario y $cuenta." -ForegroundColor Green

# --- 3. Compartirla solo con el usuario de escaneo ---
if (Get-SmbShare -Name $Recurso -ErrorAction SilentlyContinue) {
  Write-Host "3. La carpeta compartida $Recurso ya existe." -ForegroundColor Yellow
} else {
  New-SmbShare -Name $Recurso -Path $Carpeta -ChangeAccess "$env:COMPUTERNAME\$Usuario" | Out-Null
  Write-Host "3. Compartida como \\$env:COMPUTERNAME\$Recurso" -ForegroundColor Green
}

# --- 4. Firewall: solo los rangos indicados ---
$regla = 'SGD - Escaneos de impresoras (SMB)'
if (Get-NetFirewallRule -DisplayName $regla -ErrorAction SilentlyContinue) {
  Set-NetFirewallRule -DisplayName $regla -RemoteAddress $Rangos
  Write-Host "4. Regla de firewall actualizada: $($Rangos -join ', ')" -ForegroundColor Green
} else {
  New-NetFirewallRule -DisplayName $regla -Direction Inbound -Protocol TCP -LocalPort 445 `
    -RemoteAddress $Rangos -Action Allow | Out-Null
  Write-Host "4. Regla de firewall creada: $($Rangos -join ', ')" -ForegroundColor Green
}

# --- 5. Resumen ---
Write-Host ''
Write-Host '=== Configuración del SGD (servicio SGD-API) ===' -ForegroundColor Cyan
Write-Host "ESCANEOS_CARPETA=$Carpeta"
Write-Host "ESCANEOS_SERVIDOR=$env:COMPUTERNAME"
Write-Host "ESCANEOS_RECURSO=$Recurso"
Write-Host "ESCANEOS_USUARIO=$Usuario"
Write-Host ''
Write-Host '=== En cada impresora (Address Book -> Add Contact -> Network SMB) ===' -ForegroundColor Cyan
Write-Host "Type: Host Name | Host Name: $env:COMPUTERNAME | Share: $Recurso | Login Name: $Usuario"
Write-Host 'Document Path: la subcarpeta que muestra el SGD al agregar la impresora (Administración -> Escáneres)'
