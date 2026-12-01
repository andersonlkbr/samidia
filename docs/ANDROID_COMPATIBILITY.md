# Matriz de Compatibilidade Android & Compilação dos APKs — SAmídia v3.0

## Variantes Oficiais do Aplicativo (`SAmidiaPlayer`)

O projeto Android em `SAmidiaPlayer/` utiliza **Product Flavors** do Gradle para gerar duas variantes distintas, ambas com reprodução **nativa** (`VideoView` + `ImageView` com downsampling `BitmapFactory`), cache em disco local (`MediaCacheManager`), `BootReceiver`, `FLAG_KEEP_SCREEN_ON`, suporte a Android TV (`LEANBACK_LAUNCHER`) e controle remoto D-Pad — sem exigir root ou Google Play Services.

| Variante | Package ID | `minSdk` | `targetSdk` | Perfil de Vídeo Padrão | Validação HTTPS |
|---|---|---|---|---|---|
| **Legacy** (`legacyDebug` / `legacyRelease`) | `com.samidia.player.legacy` | **API 21** (Android 5.0+) | API 34 | `economico` (480p H.264 Baseline) | Estrita (nunca desativada) |
| **Modern** (`modernDebug` / `modernRelease`) | `com.samidia.player` | **API 24** (Android 7.0+) | API 34 | `padrao` (1080p H.264) | Estrita (TLS 1.2/1.3) |

## Matriz Real de Compatibilidade por Versão do Android

| Versão Android | API | Player Web | App Nativo | Observações Técnicas Reais |
|---|---|---|---|---|
| **Android 4.4 (KitKat)** | 19 | Modo Legado ES5 (com restrição TLS/Cache) | Não suportado na build atual (`minSdk 21`) | Dependências `androidx.appcompat:1.6.1` + `material:1.10.0` + TLS 1.2 padrão + expiração da CA raiz DST Root CA X3 (Let's Encrypt) impedem HTTPS moderno sem enfraquecer segurança. Usar Player Web em rede local/proxy corporativo ou atualizar dispositivo. |
| **Android 5.0 / 5.1 (Lollipop)** | 21–22 | Modo Legado ES5 | **APK Legacy** (`minSdk 21`) | Compilação verificada. Nota importante sobre HTTPS: dispositivos Android 5.x–7.0 sem atualização de certificados raiz do sistema podem rejeitar certificados Let's Encrypt ISRG Root X1 recentes; prefira certificados compatíveis ou CA instalada no dispositivo, nunca desative verificação TLS. |
| **Android 6.0 (Marshmallow)** | 23 | Modo Legado ES5 | **APK Legacy** | Reprodução nativa H.264 Baseline 480p/720p via `VideoView` com baixo consumo de RAM. |
| **Android 7.0 / 7.1 (Nougat)** | 24–25 | Modo Moderno ou Legado (auto) | **APK Modern** (`minSdk 24`) | Android 7.1.1+ possui ISRG Root X1 nativo para Let's Encrypt. |
| **Android 8 / 9 (Oreo / Pie)** | 26–28 | Modo Moderno (Offline-First) | **APK Modern** | Auto-boot via `BOOT_COMPLETED` totalmente funcional. |
| **Android 10+ / Android TV / Google TV** | 29–34 | Modo Moderno (Offline-First) | **APK Modern** | Aparece no launcher Leanback da Android TV. Nota: Android 10+ restringe `startActivity` em background no `BOOT_COMPLETED`; para auto-start 100% garantido no Android 10+, habilite "Exibir sobre outros apps" (`SYSTEM_ALERT_WINDOW`) nas configurações do dispositivo ou use modo Device Owner/Kiosk MDM. |

## Compilação dos APKs

Pré-requisitos: **JDK 17** e Android SDK (API 34).

### Windows (PowerShell)
```powershell
$env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot"
cd SAmidiaPlayer
.\gradlew.bat assembleLegacyDebug assembleModernDebug
```

### Linux / macOS
```bash
cd SAmidiaPlayer
./gradlew assembleLegacyDebug assembleModernDebug
```

Os arquivos gerados ficam em:
- `SAmidiaPlayer/app/build/outputs/apk/legacy/debug/app-legacy-debug.apk`
- `SAmidiaPlayer/app/build/outputs/apk/modern/debug/app-modern-debug.apk`

Para gerar APKs assinados de produção (`assembleLegacyRelease` / `assembleModernRelease`), configure seu `signingConfigs` com keystore própria no `app/build.gradle`.

## Controles e Atalhos no App Android

- **5 toques no canto superior direito** (touch) ou **tecla MENU** ou **5x OK/Center no controle remoto**: abre o menu técnico (Forçar Sincronização, Limpar Cache Local, Desvincular Dispositivo).
- **Botão Voltar (Back):** bloqueado para impedir saída acidental da exibição comercial.
