(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-EXPIRY u101)
(define-constant ERR-ALREADY-ISSUED u102)
(define-constant ERR-INVALID-LICENSE-ID u103)
(define-constant ERR-TRANSFER-NOT-ALLOWED u104)
(define-constant ERR-INVALID-METADATA u105)
(define-constant ERR-INVALID-AUTHORITY u106)
(define-constant ERR-MAX-LICENSES-EXCEEDED u107)
(define-constant ERR-INVALID-STATUS u108)
(define-constant ERR-INVALID-UPDATE u109)
(define-constant ERR-INVALID-DOB u110)

(define-trait authority-trait
  ((is-authority (principal) (response bool uint))))

(define-non-fungible-token license-nft uint)

(define-data-var last-id uint u0)
(define-data-var max-licenses uint u1000000)
(define-data-var authority-contract (optional principal) none)

(define-map licenses
  uint
  {
    issuer: principal,
    driver: principal,
    expiry: uint,
    issue-date: uint,
    dob: uint,
    license-type: (string-utf8 20),
    restrictions: (list 5 (string-utf8 10)),
    status: bool
  }
)

(define-map license-metadata
  uint
  {
    address: (string-utf8 100),
    name: (string-utf8 50),
    nationality: (string-utf8 50)
  }
)

(define-map license-updates
  uint
  {
    updated-at: uint,
    updater: principal,
    old-status: bool,
    new-status: bool
  }
)

(define-read-only (get-license (id uint))
  (map-get? licenses id)
)

(define-read-only (get-license-metadata (id uint))
  (map-get? license-metadata id)
)

(define-read-only (get-license-update (id uint))
  (map-get? license-updates id)
)

(define-read-only (get-last-id)
  (ok (var-get last-id))
)

(define-read-only (is-valid-license (id uint))
  (match (map-get? licenses id)
    license (ok (and (get status license) (> (get expiry license) block-height)))
    (err ERR-INVALID-LICENSE-ID))
)

(define-private (validate-expiry (expiry uint))
  (if (> expiry block-height)
    (ok true)
    (err ERR-INVALID-EXPIRY))
)

(define-private (validate-dob (dob uint))
  (if (and (> dob u0) (<= (- block-height dob) u150))
    (ok true)
    (err ERR-INVALID-DOB))
)

(define-private (validate-license-type (type (string-utf8 20)))
  (if (or (is-eq type u"standard") (is-eq type u"commercial") (is-eq type u"motorcycle"))
    (ok true)
    (err ERR-INVALID-METADATA))
)

(define-private (validate-restrictions (restrictions (list 5 (string-utf8 10))))
  (if (<= (len restrictions) u5)
    (ok true)
    (err ERR-INVALID-METADATA))
)

(define-private (validate-metadata (address (string-utf8 100)) (name (string-utf8 50)) (nationality (string-utf8 50)))
  (if (and (> (len address) u0) (> (len name) u0) (> (len nationality) u0))
    (ok true)
    (err ERR-INVALID-METADATA))
)

(define-public (set-authority-contract (contract principal))
  (begin
    (asserts! (is-none (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (var-set authority-contract (some contract))
    (ok true))
)

(define-public (issue-license
  (driver principal)
  (expiry uint)
  (dob uint)
  (license-type (string-utf8 20))
  (restrictions (list 5 (string-utf8 10)))
  (address (string-utf8 100))
  (name (string-utf8 50))
  (nationality (string-utf8 50)))
  (let
    (
      (id (+ (var-get last-id) u1))
      (authority (unwrap! (var-get authority-contract) (err ERR-INVALID-AUTHORITY)))
    )
    (asserts! (< (var-get last-id) (var-get max-licenses)) (err ERR-MAX-LICENSES-EXCEEDED))
    (asserts! (is-authority authority tx-sender) (err ERR-NOT-AUTHORIZED))
    (try! (validate-expiry expiry))
    (try! (validate-dob dob))
    (try! (validate-license-type license-type))
    (try! (validate-restrictions restrictions))
    (try! (validate-metadata address name nationality))
    (try! (nft-mint? license-nft id driver))
    (map-set licenses id
      {
        issuer: tx-sender,
        driver: driver,
        expiry: expiry,
        issue-date: block-height,
        dob: dob,
        license-type: license-type,
        restrictions: restrictions,
        status: true
      }
    )
    (map-set license-metadata id
      {
        address: address,
        name: name,
        nationality: nationality
      }
    )
    (var-set last-id id)
    (print { event: "license-issued", id: id, driver: driver })
    (ok id))
)

(define-public (update-license-status (id uint) (new-status bool))
  (let
    (
      (license (unwrap! (map-get? licenses id) (err ERR-INVALID-LICENSE-ID)))
      (authority (unwrap! (var-get authority-contract) (err ERR-INVALID-AUTHORITY)))
    )
    (asserts! (is-authority authority tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (is-eq (get status license) new-status)) (err ERR-INVALID-UPDATE))
    (map-set licenses id
      {
        issuer: (get issuer license),
        driver: (get driver license),
        expiry: (get expiry license),
        issue-date: (get issue-date license),
        dob: (get dob license),
        license-type: (get license-type license),
        restrictions: (get restrictions license),
        status: new-status
      }
    )
    (map-set license-updates id
      {
        updated-at: block-height,
        updater: tx-sender,
        old-status: (get status license),
        new-status: new-status
      }
    )
    (print { event: "status-updated", id: id, status: new-status })
    (ok true))
)

(define-public (transfer (id uint) (sender principal) (recipient principal))
  (err ERR-TRANSFER-NOT-ALLOWED))