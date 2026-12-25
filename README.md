# Дорога домой

Мобильная survival-песочница PWA: строй убежище, копи энергию, переживай орды зомби.

Играть: **https://vladimirqwerty.github.io/doroga-domoy/**

## Технологии

Чистый vanilla JS (Canvas2D, без сборки и зависимостей), service worker для офлайна,
сейв в localStorage. Тесты: headless-харнесс на Node (`tools/test-game.mjs` лежит в основном репозитории проекта).

## Управление

Виртуальный джойстик — движение, кнопка «Атака» — бой, «Собрать» — ресурсы, «Крафт» — постройки.
Клавиатура: стрелки/WASD, пробел — атака, E — собрать, B — постройки.

## Графика

Пиксельные ассеты (интерьер, герой): [Anokolisa — Pixel Crawler Free Pack](https://anokolisa.itch.io/) (свободное
использование, правки разрешены) и [CraftPix free — base male character](https://craftpix.net/) (free-лицензия).
Иконки предметов: [jehal — 24 Survival Pixel Art Icons](https://jehal.itch.io/24-survival-pixel-art-icons)
(CC BY 3.0, автор Jesper Brun Halfter) и [Domin Dev — Free Pixel Survival Items Pack](https://domin-dev.itch.io/free-pixel-survival-items-pack).
Машина пролога и её остов: [TopDown Vehicles v1.17](https://minzinn.itch.io/), автор @MinZiin_ —
Creative Commons Attribution 4.0 (CC BY 4.0); остов — изменённый кадр седана (вмятины, разбитые стёкла,
сорванный бампер), автор изменений — «Дорога домой».
Лазарев (hero/lazarus-листы, позы), декор хижины (лампа, рюкзак, ботинок, ковёр, дерево удара,
полки деревьев) — производные/самостоятельные пиксельные работы «Дорога домой» на базе указанных
паков; подробная атрибуция — `img/px/CREDITS.txt`.
