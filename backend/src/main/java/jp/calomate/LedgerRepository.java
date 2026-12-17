package jp.calomate;

import org.springframework.data.jpa.repository.JpaRepository;

interface LedgerRepository extends JpaRepository<Ledger, String> {}
