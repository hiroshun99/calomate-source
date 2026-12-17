package jp.calomate;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.UUID;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ActiveProfiles("test")
@SpringBootTest
@AutoConfigureMockMvc
class LedgerTest {
    static final String MEALS = "/internal/v1/meals";
    static final String LEDGER = "/internal/v1/ledger";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @DynamicPropertySource
    static void signingKey(DynamicPropertyRegistry config) {
        config.add("calomate.auth.public-key-path", () -> LedgerAuthFixture.PUBLIC.toString());
    }
    final String user = UUID.randomUUID().toString();
    final String id = UUID.randomUUID().toString();

    ObjectNode meal() throws Exception {
        return ((ObjectNode) json.readTree("""
            {"date":"2026-04-01","meal":"lunch","name":"白米","amount":150,"ref":"100g",
             "per100":{"kcal":156,"protein":2.5,"fat":0.3,"carbs":37,"fiber":0},
             "foodId":"rice","source":"search"}
            """)).put("id", id);
    }

    ResultActions send(String owner, MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request.header("Authorization", "Bearer " + LedgerAuthFixture.token(owner))
                .contentType("application/json"));
    }

    @Test
    void ignoresLegacyOwnerAndRejectsMissingMalformedAndBlankCredentials() throws Exception {
        mvc.perform(get(MEALS).header("X-Calomate-Owner", user)).andExpect(status().isUnauthorized());
        mvc.perform(get(MEALS).header("Authorization", "Bearer bad")).andExpect(status().isUnauthorized());
        send("", get(MEALS)).andExpect(status().isUnauthorized());
        send("dev-user", get(MEALS)).andExpect(status().isUnauthorized());
    }

    @Test
    void validSignatureDoesNotPermitImpersonationViaHeaders() throws Exception {
        String path = MEALS + "/" + id;
        send(user, post(MEALS).content(meal().toString())).andExpect(status().isCreated());
        String other = UUID.randomUUID().toString();
        send(other, get(path).header("X-Calomate-Owner", user)).andExpect(status().isNotFound());
        send(other, put(path).header("X-Calomate-Owner", user).content(meal().toString()))
                .andExpect(status().isNotFound());
        send(other, delete(path).header("X-Calomate-Owner", user)).andExpect(status().isNotFound());
        send(user, get(path).header("X-Calomate-Owner", other)).andExpect(status().isOk());
    }

    @Test
    void rejectsTokensOutsideTrustBoundary() throws Exception {
        long now = Instant.now().getEpochSecond();
        String issuer = LedgerAuthFixture.ISSUER, audience = LedgerAuthFixture.AUDIENCE;
        var invalid = new String[] {
            LedgerAuthFixture.token(user, issuer, audience, now, now + 30, false),
            LedgerAuthFixture.token(user, "test-wrong-issuer", audience, now, now + 30, true),
            LedgerAuthFixture.token(user, issuer, "test-wrong-audience", now, now + 30, true),
            LedgerAuthFixture.token(user, issuer, audience, now - 80, now - 50, true),
            LedgerAuthFixture.token(user, issuer, audience, now + 40, now + 70, true),
            LedgerAuthFixture.token(user, issuer, audience, now, null, true),
            LedgerAuthFixture.token(user, issuer, audience, now, now + 90, true),
        };
        for (String token : invalid) {
            mvc.perform(get(MEALS).header("Authorization", "Bearer " + token))
                    .andExpect(status().isUnauthorized());
        }
    }

    @Test
    void lifecycle() throws Exception {
        String path = MEALS + "/" + id;
        send(user, post(MEALS).content(meal().toString())).andExpect(status().isCreated());
        send(user, post(MEALS).content(meal().toString())).andExpect(status().isConflict());
        send(user, get(path)).andExpect(status().isOk()).andExpect(content().json(meal().toString()));
        send(user, get(MEALS + "?date=2026-04-01")).andExpect(jsonPath("$.length()").value(1));
        send(user, get(MEALS + "?date=2026-04-02")).andExpect(jsonPath("$.length()").value(0));
        send(user, put(path).content(meal().put("amount", 80).toString())).andExpect(status().isOk());
        send(user, get(path)).andExpect(jsonPath("$.amount").value(80));
        send(user, delete(path)).andExpect(status().isNoContent());
        send(user, get(path)).andExpect(status().isNotFound());
    }

    @Test
    void identicalIdsAreIsolatedAcrossAccounts() throws Exception {
        String path = MEALS + "/" + id;
        String other = UUID.randomUUID().toString();
        send(user, post(MEALS).content(meal().toString())).andExpect(status().isCreated());
        send(other, get(path)).andExpect(status().isNotFound());
        send(other, put(path).content(meal().toString())).andExpect(status().isNotFound());
        send(other, delete(path)).andExpect(status().isNotFound());
        send(other, get(MEALS)).andExpect(jsonPath("$.length()").value(0));
        send(other, post(MEALS).content(meal().put("name","別の記録").toString())).andExpect(status().isCreated());
        send(user, get(path)).andExpect(jsonPath("$.name").value("白米"));
    }

    @ParameterizedTest
    @CsvSource({"amount,0","amount,-1","date,2026-02-30","meal,brunch","source,invalid","ref,grams"})
    void rejectsInvalidFields(String field, String value) throws Exception {
        send(user, post(MEALS).content(meal().put(field, value).toString())).andExpect(status().isBadRequest());
        send(user, get(MEALS)).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void rejectsMissingNutrientsAndMismatchedId() throws Exception {
        ObjectNode body = meal();
        body.withObject("/per100").remove("carbs");
        send(user, post(MEALS).content(body.toString())).andExpect(status().isBadRequest());
        send(user, put(MEALS + "/" + UUID.randomUUID()).content(meal().toString()))
                .andExpect(status().isBadRequest());
    }

    @Test
    void snapshotUpdatesAndDeletesWithoutLosingMetadata() throws Exception {
        var body = json.createObjectNode();
        body.putObject("metadata").put("onboarded", true);
        var rows = body.putArray("logs");
        String second = UUID.randomUUID().toString();
        rows.add(meal()).add(meal().put("id", second));
        var result = send(user, put(LEDGER).content(body.toString())).andExpect(status().isOk()).andReturn();
        body.set("revision", json.readTree(result.getResponse().getContentAsByteArray()).get("revision"));
        send(user, get(LEDGER)).andExpect(content().json(body.toString()));
        rows.remove(0);
        ((ObjectNode) rows.get(0)).put("amount", 20);
        send(user, put(LEDGER).content(body.toString())).andExpect(status().isOk());
        send(user, get(MEALS + "/" + id)).andExpect(status().isNotFound());
        send(user, get(MEALS + "/" + second)).andExpect(jsonPath("$.amount").value(20));
        send(user, put(LEDGER).content(body.toString())).andExpect(status().isConflict());
        send(user, get(LEDGER)).andExpect(jsonPath("$.metadata.onboarded").value(true))
                .andExpect(jsonPath("$.logs.length()").value(1));
    }

    @Test
    void individualWriteInvalidatesStaleSnapshot() throws Exception {
        var body = json.createObjectNode();
        body.putObject("metadata");
        body.putArray("logs").add(meal());
        var result = send(user, put(LEDGER).content(body.toString())).andExpect(status().isOk()).andReturn();
        body.set("revision", json.readTree(result.getResponse().getContentAsByteArray()).get("revision"));
        send(user, delete(MEALS + "/" + id)).andExpect(status().isNoContent());
        send(user, put(LEDGER).content(body.toString())).andExpect(status().isConflict());
        send(user, get(LEDGER)).andExpect(jsonPath("$.logs.length()").value(0));
    }

    private String analysisPath(String date, int days, String revision) {
        return "/internal/v1/ledger/daily-totals?end=" + date + "&days=" + days + "&revision=" + revision;
    }

    private String createAnalysisLedger(String owner, ObjectNode... meals) throws Exception {
        var body = json.createObjectNode();
        body.putObject("metadata");
        var logs = body.putArray("logs");
        for (var item : meals) logs.add(item);
        var result = send(owner, put(LEDGER).content(body.toString()))
                .andExpect(status().isOk()).andReturn();
        return json.readTree(result.getResponse().getContentAsByteArray()).get("revision").asText();
    }

    @Test
    void dailyTotalsScaleAndGroupSavedMealsWithoutRounding() throws Exception {
        var first = meal().put("date", "2028-02-29").put("amount", 33);
        var second = meal().put("id", UUID.randomUUID().toString())
                .put("date", "2028-02-29").put("amount", 17).put("ref", "serving");
        var earlier = meal().put("id", UUID.randomUUID().toString()).put("date", "2028-02-24");
        var future = meal().put("id", UUID.randomUUID().toString()).put("date", "2028-03-02");
        String revision = createAnalysisLedger(user, first, second, earlier, future);
        send(user, get(analysisPath("2028-03-01", 7, revision)))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
                .andExpect(jsonPath("$.length()").value(7))
                .andExpect(jsonPath("$[0].date").value("2028-02-24"))
                .andExpect(jsonPath("$[0].kcal").value(234))
                .andExpect(jsonPath("$[5].date").value("2028-02-29"))
                .andExpect(jsonPath("$[5].kcal").value(78))
                .andExpect(jsonPath("$[5].protein").value(1.25))
                .andExpect(jsonPath("$[5].fat").value(org.hamcrest.Matchers.closeTo(0.15, 1e-12), Double.class))
                .andExpect(jsonPath("$[5].carbs").value(18.5))
                .andExpect(jsonPath("$[5].fiber").doesNotExist())
                .andExpect(jsonPath("$[6].date").value("2028-03-01"))
                .andExpect(jsonPath("$[6].kcal").value(0))
                .andExpect(jsonPath("$[6].protein").value(0));
        // Reading stats must not rotate the write revision.
        send(user, get(LEDGER)).andExpect(jsonPath("$.revision").value(revision));
    }

    @Test
    void analysisRejectsStaleAndForeignSnapshotsAndReturnsOnlyOwnDays() throws Exception {
        String other = UUID.randomUUID().toString();
        String theirs = createAnalysisLedger(other, meal());
        String ours = createAnalysisLedger(user);
        mvc.perform(get(analysisPath("2026-04-01", 7, ours))).andExpect(status().isUnauthorized());
        send(user, get(analysisPath("2026-04-01", 7, theirs))).andExpect(status().isConflict());
        send(user, get(analysisPath("2026-04-01", 30, ours)).header("X-Calomate-Owner", other))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(30))
                .andExpect(jsonPath("$[29].kcal").value(0));
        send(user, post(MEALS).content(meal().toString())).andExpect(status().isCreated());
        send(user, get(analysisPath("2026-04-01", 7, ours))).andExpect(status().isConflict());
    }

    @Test
    void thirtyDayWindowIncludesItsEdgesAcrossNewYear() throws Exception {
        String revision = createAnalysisLedger(user,
                meal().put("date", "2027-12-17").put("amount", 1000),
                meal().put("id", UUID.randomUUID().toString()).put("date", "2027-12-18").put("amount", 50),
                meal().put("id", UUID.randomUUID().toString()).put("date", "2028-01-16").put("amount", 25),
                meal().put("id", UUID.randomUUID().toString()).put("date", "2028-01-17").put("amount", 1000));
        String path = analysisPath("2028-01-16", 30, revision);

        send(user, get(path)).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(30))
                .andExpect(jsonPath("$[0].date").value("2027-12-18"))
                .andExpect(jsonPath("$[0].kcal").value(78))
                .andExpect(jsonPath("$[14].date").value("2028-01-01"))
                .andExpect(jsonPath("$[14].kcal").value(0))
                .andExpect(jsonPath("$[29].date").value("2028-01-16"))
                .andExpect(jsonPath("$[29].kcal").value(39));

        send(user, get(analysisPath("2028-01-16", 7, revision))).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].date").value("2028-01-10"))
                .andExpect(jsonPath("$[6].kcal").value(39));
    }

    @Test
    void analysisCannotWriteOrCreateLedger() throws Exception {
        String absentRevision = UUID.randomUUID().toString();
        send(user, get(analysisPath("2028-01-16", 7, absentRevision))).andExpect(status().isConflict());
        send(user, get(LEDGER)).andExpect(status().isNotFound());

        String revision = createAnalysisLedger(user, meal());
        send(user, post(analysisPath("2026-04-01", 7, revision)).content("{}"))
                .andExpect(status().isMethodNotAllowed());
        send(user, get(analysisPath("2026-04-01", 7, revision))).andExpect(status().isOk())
                .andExpect(jsonPath("$[6].kcal").value(234));
        send(user, get(LEDGER)).andExpect(jsonPath("$.revision").value(revision))
                .andExpect(jsonPath("$.logs.length()").value(1));
    }

    @Test
    void dailyTotalsRejectInvalidDatesAndRanges() throws Exception {
        String revision = createAnalysisLedger(user);
        send(user, get(analysisPath("2026-02-30", 7, revision))).andExpect(status().isBadRequest());
        send(user, get(analysisPath("2026-04-01", 31, revision))).andExpect(status().isBadRequest());
        send(user, get(analysisPath("2026-04-01", 7, "not-a-revision"))).andExpect(status().isBadRequest());
    }

    @Test
    void rejectsDuplicateIdsWithoutPartialSave() throws Exception {
        var body = json.createObjectNode();
        body.putObject("metadata");
        body.putArray("logs").add(meal()).add(meal());
        send(user, put(LEDGER).content(body.toString())).andExpect(status().isBadRequest());
        send(user, get(LEDGER)).andExpect(status().isNotFound());
    }
}
