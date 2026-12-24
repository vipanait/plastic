-- Зависший запрос сайта не должен держать соединение и блокировки: дальше ждать всё равно некому.
-- Действует только на сайт: миграции и перенос из Excel идут от другой роли.
alter role plastic_api set statement_timeout = '15s';
alter role plastic_api set lock_timeout = '5s';
alter role plastic_api set idle_in_transaction_session_timeout = '15s';
