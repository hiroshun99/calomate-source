package jp.calomate;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

import static org.junit.jupiter.api.Assertions.*;

// Run explicitly against a disposable local database, never the configured application URL.
@ActiveProfiles({"test", "postgres"})
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:postgresql://127.0.0.1:${CALOMATE_TEST_PORT:5432}/calomate_test",
    "spring.datasource.username=${CALOMATE_TEST_USER:calomate}",
    "spring.datasource.password=${CALOMATE_TEST_PASSWORD}"
})
class PostgresLedgerIT extends LedgerTest {
    @Autowired JdbcTemplate sql;

    @Test
    void versionedSchemaUsesJsonbAndOwnerDateIndex() {
        assertEquals(1, sql.queryForObject("""
            SELECT count(*) FROM calomate.flyway_schema_history
            WHERE version = '1' AND success
            """, Integer.class));
        assertEquals(2, sql.queryForObject("""
            SELECT count(*) FROM information_schema.columns
            WHERE table_schema = 'calomate' AND data_type = 'jsonb'
              AND (table_name, column_name) IN (('ledger','metadata'), ('meal_entry','per100'))
            """, Integer.class));
        assertEquals(1, sql.queryForObject("""
            SELECT count(*) FROM pg_indexes
            WHERE schemaname = 'calomate' AND tablename = 'meal_entry'
              AND indexdef LIKE '%(owner_id, meal_date)%'
            """, Integer.class));
    }
}
