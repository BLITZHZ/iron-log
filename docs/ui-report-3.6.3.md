# IRON LOG · Проверка 3.6.3

Изменения наложены на незакоммиченный этап 3.6.2 при HEAD `1e58e0a`. [Справочник дизайн-системы](design-system.md) и [статус проекта](project-status.md).

## Визуальный контроль

В отдельном профиле Chrome с теми же синтетическими программами, 14 записями и черновиком повторно снят эталон 3.6.2 перед правками. Время тренировок зафиксировано, чтобы текст подтверждения удаления не менялся. Отдельная съёмка после изменений дала **13 из 13 побайтно одинаковых пар PNG**. Размер 390 × 844 CSS px, для кадров 11 и 13 — 320 × 640, DPR 2.

| Экран | 3.6.2 | 3.6.3 |
|---|---|---|
| Старт | [До](screenshots/3.6.3/before/01-start.png) | [После](screenshots/3.6.3/after/01-start.png) |
| Тренировка | [До](screenshots/3.6.3/before/02-workout.png) | [После](screenshots/3.6.3/after/02-workout.png) |
| Подходы | [До](screenshots/3.6.3/before/03-sets.png) | [После](screenshots/3.6.3/after/03-sets.png) |
| Программы | [До](screenshots/3.6.3/before/04-programs.png) | [После](screenshots/3.6.3/after/04-programs.png) |
| Состав программы | [До](screenshots/3.6.3/before/05-program.png) | [После](screenshots/3.6.3/after/05-program.png) |
| Переименование | [До](screenshots/3.6.3/before/06-edit.png) | [После](screenshots/3.6.3/after/06-edit.png) |
| История | [До](screenshots/3.6.3/before/07-history.png) | [После](screenshots/3.6.3/after/07-history.png) |
| Подтверждение удаления | [До](screenshots/3.6.3/before/08-delete.png) | [После](screenshots/3.6.3/after/08-delete.png) |
| Статистика | [До](screenshots/3.6.3/before/09-analytics.png) | [После](screenshots/3.6.3/after/09-analytics.png) |
| Графики | [До](screenshots/3.6.3/before/10-charts.png) | [После](screenshots/3.6.3/after/10-charts.png) |
| Узкий экран | [До](screenshots/3.6.3/before/11-narrow.png) | [После](screenshots/3.6.3/after/11-narrow.png) |
| Поиск | [До](screenshots/3.6.3/before/12-search.png) | [После](screenshots/3.6.3/after/12-search.png) |
| Длинное имя | [До](screenshots/3.6.3/before/13-overflow.png) | [После](screenshots/3.6.3/after/13-overflow.png) |

При 320, 360, 390, 430 и 1440 CSS px проверены старт, программы, состав программы, переименование, история, удаление, аналитика, выбор упражнения и активная тренировка. До и после пройдены 45/45 сочетаний при стандартном масштабе. Контроль включал ширину документа и содержимого, соседние кнопки одной группы, размеры целей и переносы подписей вкладок и единиц повторений. Полное совпадение относится к указанным снимкам Chrome.

## Исполнение проверок

| Проверка | Результат |
|---|---|
| npm test | 132/132, включая проверки 3.6.2 |
| JVM testDebugUnitTest | 1/1 JournalBridgeTest |
| Instrumentation API 37 | 2/2 AppLaunchTest и JournalDatabaseTest, штатный пакет на отдельном Debug AVD |
| Oxlint и git diff --check | Пройдены |
| Android Lint | Debug и Release по 0 ошибок, 33 предупреждения. Основные темы — иконки, неиспользуемые ресурсы, порядок манифеста и параметры сборки |
| Производственные сборки | Vite с PWA, Vite с CAPACITOR_BUILD, cap copy android и assembleRelease прошли |

Обычный Android Lint завершился исключением SarifReporter.computeContext. Для повторной проверки временный init-скрипт отключил только вывод SARIF. Правила анализа сохранены. Отчёты доступны локально в android/app/build/reports/lint-results-{debug,release}.txt.

В офлайн-кеше отсутствовал gradle-work-action для connectedDebugAndroidTest. Тестовые APK собраны Gradle и запущены через adb shell am instrument. Первый запуск с временным суффиксом пакета дал ожидаемое после диагностики расхождение в проверке точного applicationId. На втором эмуляторе использованы штатные идентификаторы без изменения тестов. Обе проверки прошли.

## Подписанная сборка и обновление

Локальный файл [iron-log-stage3.6.3-release.apk](../android/app/release/iron-log-stage3.6.3-release.apk) в исключённом из Git каталоге. Размер 2 045 141 байт. Пакет com.blitzhz.ironlog, versionCode 1, versionName 1.0, как в 3.5.1. Это промежуточное обновление через установку APK поверх существующего пакета. Для публикации в магазине номер версии следует пересмотреть.

- SHA-256 APK `0aa997841745e16519ccfc5d5c4b35c786732fa3184c9a6b339006f505edc1ec`.
- SHA-256 сертификата обеих версий `5ed4f5f5fbfcc7ab19c7161cae8690af333c1ac7370533c1f5a4e094c7c4513e`.
- Проверены подписи v2/v3, zipalign -c -P 16 4 и отсутствие признака debuggable. Хеш установленного base.apk совпал с файлом.
- Временный Release AVD API 37 с синтетическим журналом. Установлена 3.5.1, сделан экспорт, затем adb install -r без удаления приложения и очистки данных. Во втором экспорте полностью совпали programs, history и currentWorkout, включая идентификаторы, даты, вес 41,25 кг и подходы 17, 15 и пустое поле черновика. Метка времени экспорта исключена. [Активная тренировка после обновления](screenshots/3.6.3/android-updated.png).
- В [диалоге выбора](screenshots/3.6.3/android-search.png) проверены отсутствие совпадений, очистка и фильтрация по Bench. Android Back закрыл поиск, повторное нажатие в активной тренировке сохранило экран и черновик.
- [При шрифте 130%](screenshots/3.6.3/android-font-130.png) на 360 CSS px первые две подписи нижней панели почти соприкасаются. Это отдельное замечание к будущему макету. [При включённом TalkBack](screenshots/3.6.3/android-talkback.png) проверен видимый фокус после Tab. Проверка речи и полного порядка обхода не выполнялась. Физическое устройство не использовалось.
