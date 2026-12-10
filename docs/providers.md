# Providers

См. основной документ: [`development/PROVIDERS.md`](development/PROVIDERS.md).

Кратко: провайдер = Python-адаптер (JSON через stdout) + Node-клиент (очередь, retry,
дедупликация resolve, кэш) + каталог, отображающий данные в DIDL-Lite со стабильными ID.
DLNA-ядро не должно знать специфику сервиса.
