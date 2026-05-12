# Публикация в VSCode Marketplace

Бюрократическая часть один раз, дальше каждый релиз — одной командой.

## 0. Что уже готово

- `package.json` со всеми обязательными для маркета полями (publisher, repository, license, keywords).
- `LICENSE` (MIT).
- `CHANGELOG.md`.
- `.vscodeignore` — чтобы в `.vsix` не уехали dev-файлы.
- `README.md` — это публичная страница на маркете.

Замени в `package.json` плейсхолдеры **до публикации**:
- `"publisher": "YOUR-PUBLISHER-ID"` → твой publisher ID из Azure DevOps (пункт 2 ниже).
- `repository.url`, `bugs.url`, `homepage` → твой реальный GitHub URL.

## 1. Создать Azure DevOps аккаунт

1. Открой [https://dev.azure.com](https://dev.azure.com) → войди под Microsoft-аккаунтом (заведи личный, если нет).
2. Согласись создать организацию (любое имя — она нужна только чтобы выдать токен).

## 2. Создать Publisher на Marketplace

1. Открой [https://marketplace.visualstudio.com/manage/publishers](https://marketplace.visualstudio.com/manage/publishers).
2. **Create publisher**. Выбери уникальный ID (например `antonkovalev`) и Display Name. ID и есть значение `publisher` в `package.json`.

## 3. Сгенерировать Personal Access Token (PAT)

1. В Azure DevOps кликни иконку пользователя → **Personal Access Tokens** → **New Token**.
2. Параметры:
   - Name: `vsce`
   - Organization: **All accessible organizations** (важно — иначе vsce его не примет)
   - Expiration: на твой вкус
   - Scopes: **Custom defined** → раскрой **Marketplace** → отметь **Manage**
3. Создай. **Скопируй токен сейчас** — больше его не покажут.

## 4. Установить vsce и залогиниться

```bash
npm install -g @vscode/vsce
cd /Users/antonkovalev/Code/vscode-typing-while-llm-thinks
vsce login YOUR-PUBLISHER-ID   # подставь свой publisher ID
# вставь PAT когда попросит
```

## 5. Собрать и опубликовать

Сухой прогон, чтобы посмотреть что попадает в пакет:

```bash
vsce package
# создаст typing-while-llm-thinks-0.1.0.vsix — открой в архиваторе, убедись что ничего лишнего
```

Если всё ок — публикуем:

```bash
vsce publish
```

Через 5–10 минут расширение появится на [marketplace.visualstudio.com](https://marketplace.visualstudio.com/) по адресу `https://marketplace.visualstudio.com/items?itemName=YOUR-PUBLISHER-ID.typing-while-llm-thinks`.

Корешам можно кидать прямую ссылку или говорить «найди в Extensions → ищи Typing While LLM Thinks».

## 6. Релизы дальше

Один в один:

```bash
# поправил версию (0.1.1, 0.2.0, и т.п.) в package.json и CHANGELOG.md
vsce publish patch    # авто-инкремент patch и публикация
# или minor / major
```

## Частые проблемы

- **«ERROR: Missing publisher name»** — забыл подставить в `package.json`.
- **«ERROR: Make sure to edit the README.md»** — vsce ругается, если README осталось из шаблона. У нас README настоящий, всё ок.
- **«ERROR: The personal access token is invalid»** — токен был создан не для «All accessible organizations», переделай.
- **«Make sure to add a LICENSE»** — у нас есть, но если ругается, пересохрани с экспликацией: `vsce package --no-yarn`.
- **Иконка не обязательна для первой публикации**, но добавит +1 к credibility. Положи `icon.png` 128×128 в корень и добавь в `package.json`: `"icon": "icon.png"`.
