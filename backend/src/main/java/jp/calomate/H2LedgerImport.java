package jp.calomate;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.LocalDate;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Offline, opt-in import from a stopped H2 file into a fresh PostgreSQL schema. */
@Component
@Profile("postgres & import-h2")
class H2LedgerImport implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(H2LedgerImport.class);
    private final JdbcTemplate db;
    private final String file;

    H2LedgerImport(JdbcTemplate db, @Value("${CALOMATE_H2_PATH}") String file) {
        this.db = db;
        this.file = file;
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void run(ApplicationArguments args) throws SQLException {
        Path base = Path.of(file).toAbsolutePath().normalize();
        if (base.toString().contains(";") || !Files.isRegularFile(Path.of(base + ".mv.db"))) {
            throw new IllegalArgumentException("Expected a local H2 file path without the .mv.db suffix");
        }
        try (Connection source = DriverManager.getConnection(
                "jdbc:h2:file:" + base + ";IFEXISTS=TRUE;ACCESS_MODE_DATA=r", "", "")) {
            db.execute("LOCK TABLE calomate.ledger, calomate.meal_entry IN ACCESS EXCLUSIVE MODE NOWAIT");
            if (Boolean.TRUE.equals(db.queryForObject("""
                    SELECT EXISTS (SELECT FROM calomate.ledger)
                        OR EXISTS (SELECT FROM calomate.meal_entry)
                    """, Boolean.class))) {
                throw new IllegalStateException("PostgreSQL ledger is not empty; import cancelled");
            }
            db.execute((ConnectionCallback<Void>) target -> {
                long owners = copy(source, target, "SELECT owner_id, version, revision, metadata FROM ledger",
                        "INSERT INTO calomate.ledger (owner_id, version, revision, metadata) VALUES (?,?,?,?::jsonb)",
                        (row, out) -> {
                            out.setString(1, row.getString("owner_id"));
                            out.setLong(2, row.getLong("version"));
                            out.setObject(3, row.getObject("revision", UUID.class));
                            out.setString(4, row.getString("metadata"));
                        });
                long meals = copy(source, target, "SELECT * FROM meal_entry", """
                        INSERT INTO calomate.meal_entry
                            (id, owner_id, meal_id, meal_date, position, slot, name, amount, ref, per100, food_id, source)
                        VALUES (?,?,?,?,?,?,?,?,?,?::jsonb,?,?)
                        """, (row, out) -> {
                            out.setLong(1, row.getLong("id"));
                            out.setString(2, row.getString("owner_id"));
                            out.setObject(3, row.getObject("meal_id", UUID.class));
                            out.setObject(4, row.getObject("meal_date", LocalDate.class));
                            out.setInt(5, row.getInt("position"));
                            out.setString(6, row.getString("slot"));
                            out.setString(7, row.getString("name"));
                            out.setDouble(8, row.getDouble("amount"));
                            out.setString(9, row.getString("ref"));
                            out.setString(10, row.getString("per100"));
                            out.setString(11, row.getString("food_id"));
                            out.setString(12, row.getString("source"));
                        });
                // Hibernate uses the sequence value as the upper bound of a block of 50 IDs.
                if (meals > 0) {
                    long next = db.queryForObject("SELECT max(id) + 50 FROM calomate.meal_entry", Long.class);
                    db.execute("ALTER SEQUENCE calomate.meal_entry_seq RESTART WITH " + next);
                }
                log.info("H2 import staged: {} ledgers, {} meals", owners, meals);
                return null;
            });
        }
    }

    @FunctionalInterface
    private interface Binder {
        void bind(ResultSet row, PreparedStatement out) throws SQLException;
    }

    private static long copy(Connection from, Connection to, String query, String insert, Binder binder)
            throws SQLException {
        try (Statement read = from.createStatement();
             ResultSet rows = read.executeQuery(query);
             PreparedStatement write = to.prepareStatement(insert)) {
            long count = 0;
            while (rows.next()) {
                binder.bind(rows, write);
                write.addBatch();
                if (++count % 250 == 0) write.executeBatch();
            }
            if (count % 250 != 0) write.executeBatch();
            return count;
        }
    }
}
