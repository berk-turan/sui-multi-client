# SuiClient Metodları - Override Edilmemiş Olanlar

Bu dosya, `SuiClient`'ta bulunan ancak `SuiMultiClient`'ta override edilmemiş metodları listeler.

## Override Edilen Metodlar (16 adet)

1. `getBalance`
2. `getAllBalances`
3. `getReferenceGasPrice`
4. `getCoins`
5. `getCoinMetadata`
6. `getObject`
7. `multiGetObjects`
8. `getOwnedObjects`
9. `getDynamicFields`
10. `getDynamicFieldObject`
11. `getTransactionBlock`
12. `multiGetTransactionBlocks`
13. `queryTransactionBlocks`
14. `executeTransactionBlock`
15. `getCheckpoint`
16. `queryEvents`

## Override Edilmemiş Metodlar (35+ adet)

### Coin & Balance İşlemleri
- `getAllCoins` - Tüm coin'leri getir (pagination ile)
- `getTotalSupply` - Coin'in toplam arzını getir

### Move & Smart Contract İşlemleri
- `getMoveFunctionArgTypes` - Move fonksiyon argüman tiplerini getir
- `getNormalizedMoveModulesByPackage` - Paket bazında normalize edilmiş Move modüllerini getir
- `getNormalizedMoveModule` - Normalize edilmiş Move modülünü getir
- `getNormalizedMoveFunction` - Normalize edilmiş Move fonksiyonunu getir
- `getNormalizedMoveStruct` - Normalize edilmiş Move struct'ını getir

### Object İşlemleri
- `tryGetPastObject` - Geçmiş bir objeyi getirmeyi dene

### Transaction İşlemleri
- `signAndExecuteTransaction` - Transaction'ı imzala ve çalıştır (yüksek seviye helper)
- `getTotalTransactionBlocks` - Toplam transaction block sayısını getir
- `devInspectTransactionBlock` - Transaction'ı development modunda incele
- `dryRunTransactionBlock` - Transaction'ı dry-run modunda çalıştır
- `waitForTransaction` - Transaction'ın tamamlanmasını bekle

### Staking İşlemleri
- `getStakes` - Stake'leri getir
- `getStakesByIds` - ID'lere göre stake'leri getir

### System State & Epoch İşlemleri
- `getLatestSuiSystemState` - En son Sui sistem durumunu getir
- `getCurrentEpoch` - Mevcut epoch bilgisini getir
- `getEpochs` - Epoch'ları listele
- `getValidatorsApy` - Validator APY'lerini getir

### Checkpoint İşlemleri
- `getLatestCheckpointSequenceNumber` - En son checkpoint sequence numarasını getir
- `getCheckpoints` - Checkpoint'leri listele (pagination ile)

### Committee & Metrics
- `getCommitteeInfo` - Committee bilgilerini getir
- `getNetworkMetrics` - Network metriklerini getir
- `getAddressMetrics` - Adres metriklerini getir
- `getEpochMetrics` - Epoch metriklerini getir
- `getAllEpochAddressMetrics` - Tüm epoch adres metriklerini getir
- `getMoveCallMetrics` - Move call metriklerini getir

### Chain & Protocol İşlemleri
- `getChainIdentifier` - Chain identifier'ı getir
- `getProtocolConfig` - Protocol konfigürasyonunu getir

### Name Service
- `resolveNameServiceAddress` - Name Service adresini çöz
- `resolveNameServiceNames` - Name Service isimlerini çöz

### Streaming & Subscription
- `subscribeEvent` - Event'lere abone ol
- `subscribeTransaction` - Transaction'lara abone ol

### Utility & Other
- `getRpcApiVersion` - RPC API versiyonunu getir
- `verifyZkLoginSignature` - ZkLogin imzasını doğrula

## Notlar

- Override edilmemiş metodlar, parent `SuiClient`'ın GraphQL transport'unu kullanır (constructor'da `SuiClientGraphQLTransport` ile başlatıldığı için).
- Bu metodlar için dual-transport (GraphQL/gRPC) desteği yoktur.
- İhtiyaç duyulduğunda bu metodlar da override edilebilir ve dual-transport desteği eklenebilir.
