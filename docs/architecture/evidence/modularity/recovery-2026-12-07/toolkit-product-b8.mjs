import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const CONFIG = {"format":1,"repository":"gustavomhss/hugr-orchestra","expectedCommit":"32df0b78768028b36204048ed806046f14362851","expectedTree":"193447d51ca39b97347b1676b9c3ff6bc21cb1dd","freeze":"bee0f6fa6c50f75b9fa2f576d60d1de93d79ae07","freezeTree":"400afd228bda3015fe8f54a603682d0ac2f8b3f9","bun":"1.3.14","subtree":"c6392b7fb232f256c89edab50e39f8521cfa01f4","from":"modules/specialists/backend/skills","to":"modules/backend-toolkit/skills","backendDigest":"98f54720a310c981eaf09160c347a5a869ca1ca4fb3021040a08ac483c613d40","contract":{"path":"docs/architecture/evidence/modularity/toolkit-product-contract.json","blob":"f78d6e3ce656789357088a890fba7de1264db660","sha256":"ae33ff456d00610709dc86aec5e044523fe53f4eefed1c94b58982d0513f7e7a"},"guide":{"path":"modules/maestro/coordination/playbooks/maestro-orchestra/agents/team/SKILL.md","relative":"maestro-orchestra/agents/team/SKILL.md","before":{"blob":"20566e9e841f04ea72c8eb616dd7778ba1f7b4f7","sha256":"2f40cce892d7d2cb9fabb9f169b32181cb0dae158792242bf98dd0d52e555f31","bytes":8149,"mode":"100644"},"after":{"blob":"8f319b4adf1dca173acc0edf497bdccd8bff04e0","sha256":"b15af0a492591da132f506edee834a4996b078667d014fc13a69b34b03431f25","bytes":8141,"mode":"100644"},"count":2,"action":"modify","transform":{"before":"modules/specialists/backend","after":"modules/backend-toolkit","count":2}},"files":[{"relative":"backend-api/SKILL.md","blob":"7cc973debeb9b3ed2ed97397b71bd150644340cc","sha256":"ac673b995f0304c2a5c9078a42311b548c5224bf0dab22d17fcb916bf7787128","bytes":5863,"mode":"100644"},{"relative":"backend-api/app-auth/SKILL.md","blob":"5c4aec27b827f325d7753fa1138b3054f5d69e47","sha256":"4c24e89328f0839f0c5c47e2a35bac7566872f98d2de0cc873ff2f3aee23f8b6","bytes":2039,"mode":"100644"},{"relative":"backend-api/codec/SKILL.md","blob":"75937ee0aa35f2feaddb73c22a06037706626d3e","sha256":"157c7b754a4e85800d149590ac872a7c95c2a4c4a106e3686db1046c420f8d7f","bytes":2832,"mode":"100644"},{"relative":"backend-api/graphql/SKILL.md","blob":"2f062de9b17bfc29d82885711cbdf7c8e4623456","sha256":"bf652281c5b3e3292d21901d0dc939e601fe0a3a569ebdd57c65f0c58550e393","bytes":2738,"mode":"100644"},{"relative":"backend-api/grpc/SKILL.md","blob":"640ad745e754d963eeca8cb01a397525e75cea6f","sha256":"b62e60afc77ee49ad42f8da26fce5f38682bf3b70972a396a5bfece6b11ddc54","bytes":2661,"mode":"100644"},{"relative":"backend-api/observability/SKILL.md","blob":"3250154c6d90ceb5aae49b60887bf11040f0b9d2","sha256":"00fc76f9f0b937a0e0f65214349e1a303e60e0187dbca3be58e95a703dc1e176","bytes":1900,"mode":"100644"},{"relative":"backend-api/rest/SKILL.md","blob":"810e68189f856fe30a0bd50267add540889b945e","sha256":"0f6c044d7a326629b265e91e055991fa5a0751140dcc42f6aa306458bba993fc","bytes":2607,"mode":"100644"},{"relative":"backend-api/sse/SKILL.md","blob":"0525983ede8f2e7f269d75be6f195934a6300458","sha256":"fefeb05ed31d93fcf0241d39fb4ad43a4c32830b0b1f9231c423e03b269d42ce","bytes":2366,"mode":"100644"},{"relative":"backend-api/upload/SKILL.md","blob":"f32d34d0c4ac92c014b2b41015fe52f548495e85","sha256":"4ad829dbbfaf393574dfd6724e46238106cb2f9bff328ac0f395a3c10d940bcd","bytes":2061,"mode":"100644"},{"relative":"backend-api/webhook/SKILL.md","blob":"5676adbc76cacefc4f15d90ba44c7ffd7aa02cc4","sha256":"c902262892ade7944fd10a32e7ebdd5bd36feda412fbf95553736eede180bdba","bytes":2227,"mode":"100644"},{"relative":"backend-api/websocket/SKILL.md","blob":"913e8e7e7f5ba4d3444b1c918c7a4fa601905b08","sha256":"d8dc7b5b91371f6f2cb6b4a6ed693c4e2430275cd19b406ab958d12160073e37","bytes":2308,"mode":"100644"},{"relative":"backend-check/SKILL.md","blob":"b0fa89cb8ddd253878c4647df83101b9811855a6","sha256":"57f86421f8f0ae4664ae0f9793be6ff0ef27850e0b1902775c93b8bb4f68f784","bytes":5046,"mode":"100644"},{"relative":"backend-check/faults/SKILL.md","blob":"79005ea2419ec6ec21f9392c87874af4add98166","sha256":"547621ea2a238c1871a944f3ae944712351c7a13430772c32e6183b49d91e171","bytes":2317,"mode":"100644"},{"relative":"backend-check/generated-inputs/SKILL.md","blob":"2fbc6589ace95b4bcb6b8d24b0b1e200a6293961","sha256":"640279a894fe6b0ab17d33d2ef760862afef972d77d6454fdefe287cbdfe7c10","bytes":2644,"mode":"100644"},{"relative":"backend-check/http-fixtures/SKILL.md","blob":"7330895069fcf3e10c6de5cf59ed954c50c7c0df","sha256":"6c635055f54d42937c6c00adb42eb2f6770d43a9be94a2a2847d03638622ff3d","bytes":2234,"mode":"100644"},{"relative":"backend-check/real-services/SKILL.md","blob":"ce33c1d59cdf4fe783af5cd32805e0d367157dad","sha256":"540711b5d2d32d910f09a804a0813ef54ad894423b93e5ef784827fd167afacb","bytes":2717,"mode":"100644"},{"relative":"backend-codegen/SKILL.md","blob":"e389cdd7dd650079d2191f21e4f1f6e65cef8c83","sha256":"ef8755479beefc3be7a36c5ff3abca74a42a5f7e91d0ca37281424227f17a318","bytes":825,"mode":"100644"},{"relative":"backend-codegen/code/SKILL.md","blob":"a8cc415a0c446c866e0a134b990fd5932f4c5a83","sha256":"fdf88fa1ba90ebad3b187af9df1fd3fac109fed53435082f7b14d337941f41e5","bytes":395,"mode":"100644"},{"relative":"backend-codegen/code/ast-grep/SKILL.md","blob":"31a05b0e5da5946507cbaeb6c845ede87dfe8698","sha256":"df73309438a2fa30a394709c033ed1de9871866872472f7dd780f3f5b104a1b4","bytes":4288,"mode":"100644"},{"relative":"backend-codegen/kube/SKILL.md","blob":"7f195250086f7f1f440b76a5802185c0755ae8ed","sha256":"60d09439524811c8ea4227cfe1f473a0f6b661ecb10c0a0fbe526c15dd7c44a9","bytes":483,"mode":"100644"},{"relative":"backend-codegen/kube/controller-gen/SKILL.md","blob":"b706f765ca07ff2701e6224075b51d9ac841fb65","sha256":"04853703c75efc8bec49f089af8c081d0ae8b714de43e1e31b3e4c09d8b3ae8c","bytes":4622,"mode":"100644"},{"relative":"backend-codegen/kube/kopium/SKILL.md","blob":"ca4bef4f65a110e31e8b70cd3d833e22b7e80740","sha256":"6fe49b3cdb27b8397012dc568abfee2e04db8f3d0b386e1428377462cefe153d","bytes":4754,"mode":"100644"},{"relative":"backend-codegen/kube/kubeconform/SKILL.md","blob":"827fc011f91982d14b2b225ffbaf001af99bbd31","sha256":"e1bd64dd35e6f4a65e10ee2249c5e0b1b4fe7e6f806de5b1ebc67adcc2a22712","bytes":3702,"mode":"100644"},{"relative":"backend-codegen/schema/SKILL.md","blob":"5b2768fc3d82fdcd9262b2863655a01dc0eb1087","sha256":"314931ea6b174f5a4f29c77418c9482f39e9beed8655b018e42eb2586de22164","bytes":520,"mode":"100644"},{"relative":"backend-codegen/schema/buf/SKILL.md","blob":"2acc80c7bed26804d56453eef67895602bccdac6","sha256":"731d0f52da7da1a3aebdf4d25a6605761fb0c55d950b01323fb187b841f7fd5d","bytes":4475,"mode":"100644"},{"relative":"backend-codegen/schema/datamodel-codegen/SKILL.md","blob":"77ce5fdfc82c671a04b0c9843ec25c5a8a40688a","sha256":"67c5e7d0dd2fea262af609d764e23b0c7d51da58e203e8c9d3857b45085ed85e","bytes":5171,"mode":"100644"},{"relative":"backend-codegen/schema/kiota/SKILL.md","blob":"195fc7519f2e290e2083b88054da03df12cec91e","sha256":"25ee0c58cc6de96ca583a6b863e052f5b53518f1a37cbd73c317427ddc4e6897","bytes":4067,"mode":"100644"},{"relative":"backend-codegen/schema/modelina/SKILL.md","blob":"ca8bc9941f9a2d218bdfd82aeffb3eaa9dac6340","sha256":"8c5f3ce746b6a8c4d6bed1e73d4b5e6dca052db419cf98bdd7f7953cd2cba9ee","bytes":4531,"mode":"100644"},{"relative":"backend-codegen/schema/ogen/SKILL.md","blob":"320c007206d1c23ea166a929f767573bde3d602d","sha256":"2c046a33365dede72aa26bdabdcb70a97c208512edd88c43fd22ef435f25c0ae","bytes":4503,"mode":"100644"},{"relative":"backend-codegen/schema/openapi-generator/SKILL.md","blob":"32b1c177c7be83963c0b3ae35bb45dac533af554","sha256":"20a84e38f2c0eb86e00f78c52e33cd270089a3daa6014f98bcfd5e93fb16cabe","bytes":4819,"mode":"100644"},{"relative":"backend-codegen/schema/orval/SKILL.md","blob":"5a40cd33905135150a45658d31a345ce986d32e3","sha256":"1c7fe351bde3a35b67c4606d816f2622214e698763bfdc0ce1182004c03a8e86","bytes":4697,"mode":"100644"},{"relative":"backend-codegen/schema/protoc-gen-es/SKILL.md","blob":"a11ee56597e38858e0a93ea7bfa3dd4e52cfce1c","sha256":"4dbaa8e4b1e4976d3322fa07a2778f0d68affe62abd4055f9ea7e12ac904cd26","bytes":5224,"mode":"100644"},{"relative":"backend-codegen/sql/SKILL.md","blob":"3b50aa14c7acfc81ab946381dadc75c98f36a45a","sha256":"1e1b043a1fea9d9175d1ae9ea64c61b1f2b2978669d9a9d5f8847ae66c2ad352","bytes":443,"mode":"100644"},{"relative":"backend-codegen/sql/datafusion-cli/SKILL.md","blob":"dffbcebd0055eaf322d801b782fc0fd4acc6d17a","sha256":"59d67238979204c2125365a170fd33b95a28b560d1ceab3df8d752e8a2a958b9","bytes":4123,"mode":"100644"},{"relative":"backend-codegen/sql/gocqlx-schemagen/SKILL.md","blob":"bc7bf8794b5c14d201a14f85b9d8801b0c33c447","sha256":"63aa7ce365d8335f5221d1b84819651288df5ed644e28ad65094713f0a87f555","bytes":5491,"mode":"100644"},{"relative":"backend-codegen/sql/kysely-codegen/SKILL.md","blob":"ba1f002ebc0bedd39e23288ce1c089d1b833423e","sha256":"03599c0974816190b5f6e3ad0ff0ff9c12dab23c1836f2225c3fdf80567e51c7","bytes":3720,"mode":"100644"},{"relative":"backend-codegen/sql/postgres-language-server/SKILL.md","blob":"81a2fafb0836362ab48c34d67a92214020ae2add","sha256":"7929e108ce39160807b824e4a0973007ce0f3fa0a18db3a55f692db45c9bc32e","bytes":3895,"mode":"100644"},{"relative":"backend-codegen/sql/sqlc/SKILL.md","blob":"b7526d657cac5170bc3736f28b6b48ded39b44cf","sha256":"8839e7430b4fa9b658cda989daf18a9ce4bae03e84d65d42892424729baba229","bytes":4682,"mode":"100644"},{"relative":"backend-codegen/sql/sqlglot/SKILL.md","blob":"f39c7b3fb60c2da4037ef8bba78aafdb6470c1e1","sha256":"329a83986d2a965b7473a1c0fcccfd80ef380866e1f3905b07c58ac46cfa7805","bytes":3317,"mode":"100644"},{"relative":"backend-codegen/sql/sqlx/SKILL.md","blob":"d0d4297a4ec9afe6082ba1e89a13d28239422c3d","sha256":"b269dc3ee13328eddfb06eb6a841ea058cac88d275ced908b894e58c38137d50","bytes":4614,"mode":"100644"},{"relative":"backend-codegen/sql/squawk/SKILL.md","blob":"0e3904d9333ec46c463d5f6398031424cf73a8d8","sha256":"adbc20e2df97877bde97223fe7e0fa89061458d94a3e827f4beec83fb180201a","bytes":4094,"mode":"100644"},{"relative":"backend-concurrency/SKILL.md","blob":"3c2c3d72d63abb43300774dbed73b45c97bec6d5","sha256":"a5a52a86d6d0c2424cbcdf448c170017d850db0650de36f8160fb94051ce7c06","bytes":4790,"mode":"100644"},{"relative":"backend-concurrency/cancellation/SKILL.md","blob":"79af5d85812f8b8b47db78b8e4c3672485937ce7","sha256":"1abaa9e6febf6516dda2fa55dc3ea1b499c03c809508569efddbb2946c557cac","bytes":2291,"mode":"100644"},{"relative":"backend-concurrency/jobs/SKILL.md","blob":"bd572ee53089a3d1be219ae850e3e7470bc0da81","sha256":"74f9a038550b39f180db475454a54d692585cc931850e9dd37ad9d2b9e345fe7","bytes":2772,"mode":"100644"},{"relative":"backend-concurrency/retries/SKILL.md","blob":"4aa0b58b560d8d2dc129c463fe8855f4f012cb68","sha256":"2a2ef50e1765b584ba0e099bb8643b6e7bed009818c1d5991b4f91b8b2221049","bytes":2748,"mode":"100644"},{"relative":"backend-concurrency/streams/SKILL.md","blob":"6235dc8c40cb6200dcd0673bac786ce10edc42f3","sha256":"38fbab03ded4bf200f0d8f4eb48005b57f9f489e4699bcbf104b079aa9bd0b70","bytes":2860,"mode":"100644"},{"relative":"backend-data/SKILL.md","blob":"dde1f1b4906a5ca3e311ff51eaa3b857d97a84cf","sha256":"180bbac2c1b49c8cae3af9a74a5d03d2b00309d104f97132e2cadf3e69d5af8d","bytes":4862,"mode":"100644"},{"relative":"backend-data/migration-phase/SKILL.md","blob":"685858d1b4af43536dc343452a6ecde32f8244c1","sha256":"f597f1a7c8fe1ad309ecd65c68efc3c4bb06170322b51aec315696234243fac1","bytes":2992,"mode":"100644"},{"relative":"backend-data/query/SKILL.md","blob":"64cf7f280af690ec7f812da563032140a0c3d447","sha256":"32aec642d0e8be971549797ebd9e79158fc6564d3baa40efcc1e88dcb680942b","bytes":2368,"mode":"100644"},{"relative":"backend-data/transaction/SKILL.md","blob":"eb8ca9c3f446c08ca6dfd051bfcee1cd98cebb15","sha256":"ec2a4d82e43beefd58104e02c8c2d1d44cc5f522683f99bf336cef291e869700","bytes":2370,"mode":"100644"},{"relative":"backend-implement/SKILL.md","blob":"06074a613a2b778265c44d2e889752dc7d2c73ac","sha256":"fb90ed6da0cb64c74ee241af48d6ba39016bdc0ee77ef35e371c440ec32dd3ee","bytes":6807,"mode":"100644"},{"relative":"backend-implement/feature/SKILL.md","blob":"1f8b94579b3ed08844e91860ccf9ffd827097f7d","sha256":"ffa8d0c00ffc79b95b72668bd71d90d9390c0d98e903059f89cd6910a5e968b9","bytes":2230,"mode":"100644"},{"relative":"backend-implement/migration/SKILL.md","blob":"e73f349a389db55411b7a0d3d27f5d877fe853ff","sha256":"5b6d109c6c60e2e27d54df7e90c7bdadae14d56b89c0d7ef958da078067d34d8","bytes":2634,"mode":"100644"},{"relative":"backend-implement/optimization/SKILL.md","blob":"c0ae375c700ed4fd1345cb938565235aa1c77a09","sha256":"050cbbdcfa870bebf2dd40c19b6286631c450a93b1b8615f1d006843df67e9ee","bytes":1752,"mode":"100644"},{"relative":"backend-implement/refactor/SKILL.md","blob":"5b42077245ccfc19b2c048a6da7f37228787fdd1","sha256":"c755b985438d657ac9cf2d278e6c51b7d45d1b949bfa7aa11dd6d679cc5064de","bytes":2058,"mode":"100644"},{"relative":"backend-implement/references/continuity.md","blob":"ce6cbf72114b03cf6fff2068eb68accd169453ee","sha256":"e8636d7a51b19016301ce4f7d8ea8b5e5e545cf611db73491ab64f40d3d034f9","bytes":4267,"mode":"100644"},{"relative":"backend-implement/repair/SKILL.md","blob":"0ad627797fe977a32d1e6f4c51d816c49121dd00","sha256":"04986327aa395de1f0ecc29bc748c8fd5c6eb5aa72beee8c3400fc9e394842cd","bytes":2328,"mode":"100644"},{"relative":"backend-implement/tests/SKILL.md","blob":"494d85764933cb54940b806312f8ff36dd2b8f5a","sha256":"c20d6f157e9c6cc30fbb5c8cc6c08d6bc86ebbcc8a7fd1e73bbf9706bc180e7e","bytes":1947,"mode":"100644"},{"relative":"backend-refactor/SKILL.md","blob":"7ff9fef7be649b6b2892cb662de41c6cb90b0725","sha256":"6b94488e3e5c640ed270bbed5741de69565df0bea4b83f8a9a2744a2e89f88ea","bytes":4226,"mode":"100644"},{"relative":"backend-refactor/scoped-transformation/SKILL.md","blob":"9f7e44b28d2c24adf218875e68d044033ee195cf","sha256":"e28ee1727f04b6e9958295444e4c15b495861e73b5f16ee4340d25fa51e779c9","bytes":2624,"mode":"100644"},{"relative":"backend-refactor/syntax-vs-symbol/SKILL.md","blob":"435c0e0fc2e1340de39ccdd6fa1adfd77eeb4cd7","sha256":"21497842905d9068a1b26c41f27c54eaf66247b50c32fb4ac25a324749b9f340","bytes":2523,"mode":"100644"}],"pins":[{"path":"modules/maestro/coordination/src/seats/seat.ts","blob":"8cf300e7c4f8945e8fff80254eb7fe1a281a936c","sha256":"f7ee1867c1cc7ba034ce6fa4939f1298f38c25098d7f4e4b31185a07ab6b5b4d","bytes":7450,"mode":"100644"},{"path":"modules/maestro/coordination/src/seats/index.ts","blob":"a4f0ecf5b5144f91837571286f91fc552be0c826","sha256":"3c46606588711e9af4f71c8c3d04c69c76435bd7ca5049b8a7fafac014673f6b","bytes":2398,"mode":"100644"},{"path":"modules/maestro/coordination/src/seats/backend.ts","blob":"57b6c41492d6baec1704fb2bdc109bb4d656a457","sha256":"443cece7cb51ff4f5424b7d475f8e072a81707615bb589d24c9f43de0ae496fb","bytes":1599,"mode":"100644"},{"path":"modules/maestro/coordination/src/seat-skill-content.ts","blob":"ee9de21c4aeceb1c9b014cdae2b710efb9d0360a","sha256":"7aaebead2a68c47dd89f2e86541d53114039d5a1b38cb00ec6c455827fcb087f","bytes":8797,"mode":"100644"},{"path":"modules/maestro/coordination/src/seat-skill-root.ts","blob":"c01632881ed8e61ee0b008fb41d36ef8ceba8afd","sha256":"804a7ec1d341ba32e074d1badd3cbce8612b218d105b61660beae44340dd705c","bytes":10150,"mode":"100644"},{"path":"modules/maestro/coordination/src/seat-skills-module.ts","blob":"a3ed7947dbf9b8a632ca1deae91a0fc1e94c94b3","sha256":"f8bb11f21a4859649f8e154c8cf468cc605c516bf219816290cb329a9c38015a","bytes":2287,"mode":"100644"},{"path":"modules/maestro/coordination/src/playbook-content.ts","blob":"bb65a4d61108a42f89d8b5424757936efc480351","sha256":"d5b24f4a95400b1e2e965605e2e81145419d17a30efd71baefbaee4b7c6741fa","bytes":2013,"mode":"100644"},{"path":"modules/maestro/coordination/src/roster.ts","blob":"2ababb5d4e24f233c604cac12a6eefd631d5f6ce","sha256":"8f95db1b05e3451995a2e973642aad150ce5633f7ef5551cafe6135879090791","bytes":12226,"mode":"100644"},{"path":"apps/cli/script/packaged-skills.ts","blob":"7b6aa98ff6fa5b97034cb3bab52dbaedd2186194","sha256":"ef2b279c0a3b24dd4e9ee46feae827bc1a468c3fb63c3a6883c2a2ffaa17e7f8","bytes":1016,"mode":"100644"},{"path":"apps/cli/script/build.ts","blob":"1356ee5f7a85c502b68ff47761d167e9e9c6f16d","sha256":"fdf21833c52d5f25023709502546c774b996e1f8c148054be89f457aca6ff32b","bytes":15911,"mode":"100755"},{"path":"packages/core/src/packaged-skills.ts","blob":"3bfc1a1d220557ca18addd33166ffe38bc5fc735","sha256":"34aaffa1dceb5dba1411ecfece00647dc54c04ccfb191f31034ea0d2c3eef78c","bytes":7627,"mode":"100644"},{"path":"packages/core/src/global.ts","blob":"ba7790536b60c6075ff37854c4db14909b779183","sha256":"385f04e29c01cfa0bb6c98ba483e22b271066b263d6fac74a88a86cf078ac790","bytes":2166,"mode":"100644"},{"path":"packages/core/src/installation/version.ts","blob":"1156468417e2e34a69eedcc28c853c49fd53c77d","sha256":"83a62d6bdb3b5f2b7b321609dd5846db17a9a0070bff20ffcd1b6fa487db2450","bytes":444,"mode":"100644"},{"path":"modules/maestro/coordination/package.json","blob":"32ed3832ad4fa45f62b065f30ef3b7eb61bc65f1","sha256":"f923fdd0660bfd3b4107c56dc1f3d3bc81398ffb2f352fb2306f3c4694604e42","bytes":1965,"mode":"100644"},{"path":"packages/core/package.json","blob":"e98f5794fc6fa5fce1f98d187fb25cdd08f6f5e5","sha256":"0e0c50da63e16453a805943815bc80c7db6ba303b4b02ceb004b6ad77918195d","bytes":39810,"mode":"100644"},{"path":"packages/script/package.json","blob":"2d54ec54a3374a1d2e059e4ff8c677df72e0bd9b","sha256":"9cab09f81cd018f20753a4383ea591c7f22ce1171a66c43c8a0a99661b062faf","bytes":2010,"mode":"100644"},{"path":"apps/cli/package.json","blob":"2f99bdf2e7be3b9b1d3d387f1d1278a2b56f27dd","sha256":"76d52c9aa51bd0fc44ab27c49ea9561dfcab9147207155a3c0a72c8314008534","bytes":1322,"mode":"100644"},{"path":"packages/script/src/skill-inventory.ts","blob":"09d787c21c7821e73236e8d4989bc351042c8f71","sha256":"91ac4c4da3760306d40bee62b3a19e05dcb0f58ce11719f8ce2cb20286a26fc3","bytes":8836,"mode":"100644"},{"path":"script/skill-source-registry.json","blob":"dde3da78f2050e8272d74438cbf7243f71cfbeea","sha256":"744b1bb051ab6cc8071e6f663540b2977083dbaeb87197db2e571ce06fc09cae","bytes":4623,"mode":"100644"},{"path":"docs/architecture/skills.md","blob":"26a301dd034667ddefa479b2a929ae6c60d697f0","sha256":"22b253290e7772f9750343af5d67db46c3f5a435c6ab2a8ab8d8dcbc15598696","bytes":5213,"mode":"100644"},{"path":".gitattributes","blob":"915ce934d259a43b145226de3d79f0b774785cff","sha256":"b05d303c7609bc746f82eaac1c065343400d34430609d936aa1bb902f9e7f7c4","bytes":3502,"mode":"100644"},{"path":"modules/maestro/coordination/playbooks/maestro-orchestra/agents/team/SKILL.md","blob":"8f319b4adf1dca173acc0edf497bdccd8bff04e0","sha256":"b15af0a492591da132f506edee834a4996b078667d014fc13a69b34b03431f25","bytes":8141,"mode":"100644"},{"path":"modules/maestro/coordination/test/seat-skill-root.test.ts","blob":"c2ea6b752ad07e10117bb545d54c71c0b4ed5119","sha256":"c3f4d8a28fb7c9c367bf8dcb2316c6b9b4d14120bc760ac7649820bcc4daa60d","bytes":15151,"mode":"100644"},{"path":"modules/maestro/coordination/test/v2-guide.test.ts","blob":"d41839111ff4b64e6e532dd0df0acbf26c911105","sha256":"80ecee2cbdce14fac1b1fb66fce9e9115462e981cfea4a7f0b9f75af8c595b38","bytes":4575,"mode":"100644"},{"path":"bun.lock","blob":"b334a7d94326f1b4308fd42d1ddf7f80b1a75aa9","sha256":"8ba2afeed0d8d8f2e124cc89ce417e5c0a34cb403d020f5f0e221244a30e232d","bytes":498182,"mode":"100644"}],"canonicalCoverage":["modules/maestro/coordination/test/seat-skill-root.test.ts","modules/maestro/coordination/test/v2-guide.test.ts"],"scope":"Skills source/embedded payload, extraction, recovery and grants witness; not the complete installed-product gate"};
const EMBEDDED = "import assert from \"node:assert/strict\";\nimport fs from \"node:fs/promises\";\nimport path from \"node:path\";\nimport { createHash } from \"node:crypto\";\nimport { SeatSkillRoot } from __ROOT_MODULE__;\nimport { backendSkills, nativeProfiles } from __ROSTER_MODULE__;\nimport { Seats } from __SEATS_MODULE__;\nimport { Global } from __GLOBAL_MODULE__;\n\nconst cfg = JSON.parse(await fs.readFile(process.argv[2], \"utf8\"));\nconst sha = (bytes) => createHash(\"sha256\").update(bytes).digest(\"hex\");\nconst blob = (bytes) => createHash(\"sha1\").update(\"blob \" + bytes.length + \"\\0\").update(bytes).digest(\"hex\");\nconst digest = (rows) => sha(rows.map(([name, item]) => name + \"\\0\" + item.sha256 + \"\\n\").join(\"\"));\nasync function inspect(root) {\n  assert.equal(await fs.realpath(root), root);\n  const result = {};\n  async function visit(dir, prefix = \"\") {\n    const info = await fs.lstat(dir);\n    assert(info.isDirectory() && !info.isSymbolicLink());\n    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {\n      const name = prefix + entry.name;\n      const full = path.join(dir, entry.name);\n      if (entry.isDirectory()) await visit(full, name + \"/\");\n      else {\n        assert(entry.isFile() && !entry.isSymbolicLink());\n        const stat = await fs.lstat(full);\n        assert.equal(stat.mode & 0o111, 0);\n        assert.equal(await fs.realpath(full), path.join(root, ...name.split(\"/\")));\n        const bytes = await fs.readFile(full);\n        result[name] = { sha256: sha(bytes), blob: blob(bytes), bytes: bytes.length };\n      }\n    }\n  }\n  await visit(root);\n  const entries = Object.entries(result).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);\n  return { entries, digest: digest(entries), files: entries.length };\n}\nassert.equal(process.platform, \"linux\");\nassert.equal(Bun.version, cfg.bun);\nassert.equal(process.env.GITHUB_REPOSITORY, cfg.repository);\nassert.equal(await fs.realpath(Global.Path.cache), cfg.cache);\nconst roots = { ...SeatSkillRoot.roots, ...(SeatSkillRoot.shared ? { team: SeatSkillRoot.shared } : {}), maestro: SeatSkillRoot.playbooks };\nassert.deepEqual(Object.keys(roots).sort(), Object.keys(cfg.trees).sort());\nconst observed = {};\nfor (const id of Object.keys(roots).sort()) {\n  const expected = cfg.trees[id];\n  const expectedRoot = path.join(cfg.cache, id + \"-skills\", cfg.version + \"-\" + expected.digest.slice(0, 12));\n  assert.equal(roots[id], expectedRoot);\n  const actual = await inspect(roots[id]);\n  assert.deepEqual(actual, expected);\n  observed[id] = { root: roots[id], digest: actual.digest, files: actual.files, ino: String((await fs.stat(roots[id])).ino) };\n}\nassert.equal(backendSkills.root, roots.backend);\nassert.deepEqual(backendSkills.names, cfg.names);\nassert.deepEqual(Seats.all.backend.skills, cfg.names);\nconst skills = Object.fromEntries([[\"*\", \"deny\"], ...cfg.names.flatMap(name => [[name, \"allow\"], [name + \"-*\", \"allow\"]])]);\nassert.deepEqual(nativeProfiles.backend.skill, skills);\nconst external = { \"*\": \"deny\", [path.join(roots.backend, \"*\")]: \"allow\", [path.join(roots.team, \"*\")]: \"allow\" };\nassert.deepEqual(nativeProfiles.backend.external_directory, external);\nconst normalised = { ...nativeProfiles.backend, external_directory: { \"*\": \"deny\", \"<backend>/*\": \"allow\", \"<team>/*\": \"allow\" } };\nassert.deepEqual(normalised, cfg.profile);\nconsole.log(\"B8_EMBEDDED_RESULT=\" + JSON.stringify({\n  expectedCommit: cfg.expectedCommit, expectedTree: cfg.expectedTree,\n  version: cfg.version, runtime: { bun: Bun.version, platform: process.platform, arch: process.arch },\n  roots: observed, backend: observed.backend, grants: { names: cfg.names, skill: skills, external, normalised }\n}));\n";
const BUILDER = "import assert from \"node:assert/strict\";\nimport fs from \"node:fs/promises\";\nimport path from \"node:path\";\nimport { createHash } from \"node:crypto\";\nconst cfg = JSON.parse(await fs.readFile(process.argv[2], \"utf8\"));\nassert.equal(process.platform, \"linux\");\nassert.equal(Bun.version, cfg.bun);\nconst text = await fs.readFile(cfg.virtualFile, \"utf8\");\nassert.equal(createHash(\"sha256\").update(text).digest(\"hex\"), cfg.virtualSha256);\nconst output = await Bun.build({\n  entrypoints: [cfg.entry],\n  target: \"bun\",\n  format: \"esm\",\n  minify: false,\n  sourcemap: \"none\",\n  splitting: false,\n  naming: { entry: \"embedded-skills.mjs\" },\n  outdir: cfg.outdir,\n  files: { \"orchestra-seat-skills.gen.ts\": text },\n  define: {\n    ORCHESTRA_SEAT_SKILLS_EMBEDDED: \"true\",\n    ORCHESTRA_VERSION: JSON.stringify(cfg.version)\n  }\n});\nfor (const log of output.logs) console.error(String(log));\nassert(output.success, \"B8 embedded build failed\");\nassert.equal(output.outputs.length, 1);\nassert.equal(output.outputs[0].kind, \"entry-point\");\nassert.equal(path.basename(output.outputs[0].path), \"embedded-skills.mjs\");\nconsole.log(\"B8_BUILD_RESULT=\" + JSON.stringify({ path: output.outputs[0].path, bytes: output.outputs[0].size, bun: Bun.version }));\n";
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const blob = (bytes) => createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const below = (root, file) => file.startsWith(root + path.sep);
const redact = (value) => String(value).replace(new RegExp(["ORCHESTRA", "OMNI"].join("_") + "_[A-Z0-9_]+", "g"), "<scope-identifier-redacted>");
function metadata(files) {
  const entries = Object.entries(files).sort(([a], [b]) => compare(a, b)).map(([name, text]) => {
    const bytes = Buffer.from(text, "utf8");
    return [name, { sha256: sha(bytes), blob: blob(bytes), bytes: bytes.length }];
  });
  return { entries, digest: sha(entries.map(([name, item]) => name + "\0" + item.sha256 + "\n").join("")), files: entries.length };
}
function normalProfile(profile) {
  return { ...profile, external_directory: { "*": "deny", "<backend>/*": "allow", "<team>/*": "allow" } };
}
async function exists(file) {
  return fs.lstat(file).then(() => true, error => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
}
function treeRows(bytes, prefix) {
  return bytes.toString("utf8").split("\0").filter(Boolean).map(row => {
    const match = /^([0-7]{6}) blob ([a-f0-9]{40})\t(.+)$/.exec(row);
    assert(match, "Unexpected Git tree entry");
    assert(match[3].startsWith(prefix + "/"));
    return { relative: match[3].slice(prefix.length + 1), mode: match[1], blob: match[2] };
  }).sort((a, b) => compare(a.relative, b.relative));
}
async function inspect(root) {
  const files = {};
  const modes = [];
  async function visit(dir, relative = "") {
    const stat = await fs.lstat(dir);
    assert(stat.isDirectory() && !stat.isSymbolicLink(), "Non-regular tree directory");
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const name = relative + entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await visit(full, name + "/");
      else {
        assert(entry.isFile() && !entry.isSymbolicLink(), "Non-regular tree file");
        const stat = await fs.lstat(full);
        assert.equal(stat.mode & 0o111, 0, "Unexpected executable skill file");
        assert.equal(await fs.realpath(full), path.join(await fs.realpath(root), ...name.split("/")));
        const bytes = await fs.readFile(full);
        const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
        assert(Buffer.from(text, "utf8").equals(bytes), "Nonlossless tree bytes");
        files[name] = text;
        modes.push([name, "100644", stat.mode & 0o777]);
      }
    }
  }
  await visit(root);
  return { files, metadata: metadata(files), modes: modes.sort(([a], [b]) => compare(a, b)) };
}

export async function qualify({ root, evidence, expectedCommit, expectedTree, freeze }) {
  assert.equal(expectedCommit, CONFIG.expectedCommit, "B8 must be reviewed and repinned for another candidate");
  assert.equal(expectedTree, CONFIG.expectedTree);
  assert.equal(freeze, CONFIG.freeze);
  assert.equal(process.platform, "linux");
  assert.equal(Bun.version, CONFIG.bun);
  assert.equal(process.env.CI, "true");
  assert.equal(process.env.GITHUB_REPOSITORY, CONFIG.repository);
  assert(/^[1-9][0-9]*$/.test(process.env.GITHUB_RUN_ID || ""));
  assert(/^[1-9][0-9]*$/.test(process.env.GITHUB_RUN_ATTEMPT || ""));
  root = await fs.realpath(root);
  const temp = await fs.realpath(process.env.RUNNER_TEMP);
  evidence = path.resolve(evidence);
  assert(below(temp, evidence) && !below(root, evidence));
  await fs.mkdir(evidence, { recursive: true });
  assert.equal(await fs.realpath(evidence), evidence);
  const receiptFile = path.join(evidence, "b8-summary.json");
  assert.equal(await exists(receiptFile), false, "Do not overwrite B8 evidence");
  const work = await fs.mkdtemp(path.join(temp, "toolkit-product-b8-"));
  const receipt = {
    format: 1, status: "RUNNING", scope: CONFIG.scope, repository: CONFIG.repository,
    expectedCommit, expectedTree, freeze, freezeTree: CONFIG.freezeTree,
    runtime: { bun: Bun.version, platform: process.platform, arch: process.arch },
    ci: { runId: process.env.GITHUB_RUN_ID, runAttempt: process.env.GITHUB_RUN_ATTEMPT, head: process.env.GITHUB_SHA },
    cases: [], commands: [], firstFailure: null, cleanup: null, sourceUnchanged: null,
    canonicalCoverageReserved: CONFIG.canonicalCoverage,
    noEnvironmentOverride: true, executionLocation: "GitHub Actions Linux",
    fullInstalledProductGate: "SEPARATE_NOT_SUBSTITUTED"
  };
  let before, failure, cacheParents = [], targets = [], active = "admission";
  async function run(args, { input, timeout = 90_000, log = true } = {}) {
    const ordinal = receipt.commands.length + 1;
    const started = Date.now();
    const child = Bun.spawn(args, { cwd: root, stdin: input === undefined ? "ignore" : "pipe", stdout: "pipe", stderr: "pipe" });
    if (input !== undefined) { child.stdin.write(input); child.stdin.end(); }
    let expired = false;
    const timer = setTimeout(() => { expired = true; child.kill("SIGKILL"); }, timeout);
    const [out, err, exit] = await Promise.all([new Response(child.stdout).arrayBuffer(), new Response(child.stderr).arrayBuffer(), child.exited]);
    clearTimeout(timer);
    const stdout = Buffer.from(out), stderr = Buffer.from(err);
    assert(stdout.length <= 32 * 1024 * 1024 && stderr.length <= 4 * 1024 * 1024, "B8 subprocess output limit");
    const item = { ordinal, args, cwd: root, status: exit, expired, durationMs: Date.now() - started, stdout: { bytes: stdout.length, sha256: sha(stdout) }, stderr: { bytes: stderr.length, sha256: sha(stderr) } };
    receipt.commands.push(item);
    if (log) {
      await fs.writeFile(path.join(evidence, String(ordinal).padStart(3, "0") + ".stdout.log"), redact(stdout.toString("utf8")));
      await fs.writeFile(path.join(evidence, String(ordinal).padStart(3, "0") + ".stderr.log"), redact(stderr.toString("utf8")));
    }
    assert(!expired && exit === 0, "B8 subprocess failed: " + JSON.stringify({ args, status: exit, expired }));
    return stdout;
  }
  const git = (args, options) => run(["git", ...args], options);
  async function snapshot() {
    return {
      head: (await git(["rev-parse", "HEAD"])).toString().trim(),
      tree: (await git(["rev-parse", "HEAD^{tree}"])).toString().trim(),
      refs: sha(await git(["for-each-ref", "--format=%(refname) %(objectname)"], { log: false })),
      index: sha(await git(["ls-files", "-s", "-z"], { log: false })),
      status: (await git(["status", "--porcelain=v1", "-z", "--untracked-files=all"], { log: false })).toString("utf8")
    };
  }
  async function pinCheck() {
    const pins = [];
    for (const item of CONFIG.pins) {
      const bytes = await fs.readFile(path.join(root, item.path));
      const stat = await fs.lstat(path.join(root, item.path));
      assert(stat.isFile() && !stat.isSymbolicLink());
      assert.equal(stat.mode & 0o111, item.mode === "100755" ? 0o111 : 0, item.path);
      assert.equal(bytes.length, item.bytes, item.path);
      assert.equal(sha(bytes), item.sha256, item.path);
      assert.equal(blob(bytes), item.blob, item.path);
      assert.equal((await git(["rev-parse", expectedCommit + ":" + item.path])).toString().trim(), item.blob);
      pins.push({ ...item, permissions: stat.mode & 0o777 });
    }
    return pins;
  }
  async function bodies(rows) {
    const ids = [...new Set(rows.map(item => item.blob))];
    const bytes = await git(["cat-file", "--batch"], { input: ids.join("\n") + "\n", log: false });
    const found = new Map();
    let offset = 0;
    for (const id of ids) {
      const end = bytes.indexOf(10, offset);
      assert(end >= offset);
      const header = bytes.subarray(offset, end).toString("ascii").split(" ");
      assert.equal(header[0], id); assert.equal(header[1], "blob"); assert(/^\d+$/.test(header[2]));
      const length = Number(header[2]), start = end + 1, stop = start + length;
      assert(stop < bytes.length && bytes[stop] === 10);
      const body = bytes.subarray(start, stop);
      assert.equal(blob(body), id);
      const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body);
      assert(Buffer.from(text, "utf8").equals(body));
      found.set(id, text); offset = stop + 1;
    }
    assert.equal(offset, bytes.length);
    return Object.fromEntries(rows.map(item => [item.relative, found.get(item.blob)]));
  }
  async function trackedTree(ref, prefix) {
    const rows = treeRows(await git(["ls-tree", "-r", "-z", ref, "--", prefix], { log: false }), prefix);
    assert(rows.length > 0, "Empty baseline/current skill tree: " + prefix);
    assert(rows.every(item => item.mode === "100644"), "Unexpected tracked skill mode");
    return { rows, files: await bodies(rows) };
  }
  async function phase(name, task) {
    active = name;
    const started = Date.now();
    const item = { name, status: "RUNNING", startedAt: new Date().toISOString() };
    receipt.cases.push(item);
    try { const result = await task(); Object.assign(item, { status: "PASS", durationMs: Date.now() - started, result }); return result; }
    catch (error) { Object.assign(item, { status: "FAIL", durationMs: Date.now() - started, error: redact(error.stack || error) }); throw error; }
  }
  const resolve = async (specifier, relative, consumer = "modules/maestro/coordination") => {
    const resolved = Bun.resolveSync(specifier, path.join(root, consumer));
    assert.equal(await fs.realpath(resolved), path.join(root, relative), specifier);
    return resolved;
  };
  const get = async (relative) => import(pathToFileURL(path.join(root, relative)).href);
  try {
    before = await snapshot();
    assert.equal(before.status, "", "B8 starts from a clean tracked candidate plus wrapper");
    receipt.actualHead = before.head; receipt.actualHeadTree = before.tree;
    await phase("admission-and-pins", async () => {
      assert.equal((await git(["rev-parse", expectedCommit + "^{tree}"])).toString().trim(), expectedTree);
      assert.equal((await git(["rev-parse", freeze + "^{tree}"])).toString().trim(), CONFIG.freezeTree);
      await git(["merge-base", "--is-ancestor", freeze, expectedCommit]);
      await git(["merge-base", "--is-ancestor", expectedCommit, before.head]);
      assert.equal((await git(["rev-parse", freeze + ":" + CONFIG.from])).toString().trim(), CONFIG.subtree);
      assert.equal((await git(["rev-parse", expectedCommit + ":" + CONFIG.to])).toString().trim(), CONFIG.subtree);
      assert.equal((await git(["ls-tree", "-r", expectedCommit, "--", CONFIG.from])).length, 0);
      const sourceContract = await git(["show", freeze + ":" + CONFIG.contract.path], { log: false });
      assert.equal(blob(sourceContract), CONFIG.contract.blob); assert.equal(sha(sourceContract), CONFIG.contract.sha256);
      return { pins: await pinCheck(), backendSubtree: CONFIG.subtree, historicalObjectsRequired: [freeze, expectedCommit], noHistoryMutation: true };
    });
    const rootModule = await resolve("@orchestra/maestro/seat-skill-root", "modules/maestro/coordination/src/seat-skill-root.ts");
    const rosterModule = await resolve("@orchestra/maestro/roster", "modules/maestro/coordination/src/roster.ts");
    const seatsModule = await resolve("@orchestra/maestro/seats", "modules/maestro/coordination/src/seats/index.ts");
    const globalModule = await resolve("@orchestra/core/global", "packages/core/src/global.ts");
    const contentModule = await resolve("@orchestra/maestro/seat-skill-content", "modules/maestro/coordination/src/seat-skill-content.ts");
    const producerModule = await resolve("@orchestra/maestro/seat-skills-module", "modules/maestro/coordination/src/seat-skills-module.ts");
    const packagedModule = await resolve("@orchestra/core/packaged-skills", "packages/core/src/packaged-skills.ts");
    const { Seats } = await import(pathToFileURL(seatsModule).href);
    const { SeatSkillContent } = await import(pathToFileURL(contentModule).href);
    const { SeatSkillRoot } = await import(pathToFileURL(rootModule).href);
    const { backendSkills, nativeProfiles } = await import(pathToFileURL(rosterModule).href);
    const { Global } = await import(pathToFileURL(globalModule).href);
    const names = [...Seats.all.backend.skills];
    let backend, trees, bundle, cliTrees, expectedTrees, profile, virtualFile, version;
    await phase("backend-61-source-identity", async () => {
      const baseline = await trackedTree(freeze, CONFIG.from);
      const current = await trackedTree(expectedCommit, CONFIG.to);
      const expected = CONFIG.files.map(item => ({ relative: item.relative, mode: item.mode, blob: item.blob })).sort((a, b) => compare(a.relative, b.relative));
      assert.deepEqual(baseline.rows, expected); assert.deepEqual(current.rows, expected);
      assert.deepEqual(baseline.files, current.files);
      const sourceRoot = path.join(root, CONFIG.to);
      assert.equal(Seats.skillSource("backend"), sourceRoot);
      backend = await SeatSkillContent.read("backend", sourceRoot, names);
      assert.deepEqual(backend, baseline.files);
      const physical = await inspect(sourceRoot);
      assert.deepEqual(physical.files, backend);
      assert.equal(physical.metadata.digest, CONFIG.backendDigest);
      for (const item of CONFIG.files) assert.deepEqual(physical.metadata.entries.find(([name]) => name === item.relative)?.[1], { sha256: item.sha256, blob: item.blob, bytes: item.bytes });
      const nodes = await SeatSkillContent.describe(sourceRoot, names.filter(name => !name.startsWith("team-")));
      assert.deepEqual(nodes.map(node => node.name).sort(), CONFIG.files.filter(item => item.relative.endsWith("/SKILL.md")).map(item => item.relative.slice(0, -"/SKILL.md".length).replaceAll("/", "-")).sort());
      assert.equal(nodes.length, 60);
      return { baselineRoot: CONFIG.from, currentRoot: CONFIG.to, files: 61, skillNodes: 60, bytes: CONFIG.files.reduce((n, item) => n + item.bytes, 0), digest: physical.metadata.digest, entries: physical.metadata.entries, modes: physical.modes };
    });
    await phase("canonical-producers-and-guide-delta", async () => {
      const { seatSkillsFiles } = await import(pathToFileURL(producerModule).href);
      const virtual = await seatSkillsFiles();
      assert.deepEqual(Object.keys(virtual), ["orchestra-seat-skills.gen.ts"]);
      virtualFile = path.join(work, "orchestra-seat-skills.gen.ts");
      await fs.writeFile(virtualFile, virtual["orchestra-seat-skills.gen.ts"], { flag: "wx" });
      bundle = (await import(pathToFileURL(virtualFile).href)).default;
      const { packagedSkills } = await get("apps/cli/script/packaged-skills.ts");
      cliTrees = await packagedSkills();
      const seatIds = Object.values(Seats.all).filter(seat => seat.skills.length).map(seat => seat.id);
      assert.deepEqual(Object.keys(bundle).sort(), [...seatIds, "team", "maestro"].sort());
      assert.deepEqual(Object.keys(cliTrees).sort(), [...seatIds, "team"].sort());
      assert.deepEqual(cliTrees, Object.fromEntries(Object.entries(bundle).filter(([id]) => id !== "maestro")));
      assert.deepEqual(bundle.backend, backend);
      assert.deepEqual((await git(["diff", "--name-only", freeze, expectedCommit, "--", "modules/maestro/coordination/src/seats"])).toString().trim().split("\n"), ["modules/maestro/coordination/src/seats/seat.ts"]);
      const priorResolver = (await git(["show", freeze + ":modules/maestro/coordination/src/seats/seat.ts"], { log: false })).toString("utf8");
      const currentResolver = await fs.readFile(path.join(root, "modules/maestro/coordination/src/seats/seat.ts"), "utf8");
      const resolverLine = '  if (id === "backend") return path.resolve(import.meta.dirname, "../../../../../modules/backend-toolkit/skills")\n';
      assert.equal(currentResolver.split(resolverLine).length - 1, 1);
      assert.equal(currentResolver.replace(resolverLine, ""), priorResolver);
      const beforeGuide = (await git(["show", freeze + ":" + CONFIG.guide.path], { log: false })).toString("utf8");
      const afterGuide = await fs.readFile(path.join(root, CONFIG.guide.path), "utf8");
      assert.equal(blob(Buffer.from(beforeGuide)), CONFIG.guide.before.blob);
      assert.equal(blob(Buffer.from(afterGuide)), CONFIG.guide.after.blob);
      assert.equal(beforeGuide.split(CONFIG.guide.transform.before).length - 1, 2);
      assert.equal(beforeGuide.replaceAll(CONFIG.guide.transform.before, CONFIG.guide.transform.after), afterGuide);
      assert.equal(afterGuide.replaceAll(CONFIG.guide.transform.after, CONFIG.guide.transform.before), beforeGuide);
      const observations = [];
      trees = {};
      for (const id of Object.keys(bundle).sort()) {
        const prefix = id === "maestro" ? "modules/maestro/coordination/playbooks" : "modules/specialists/" + id + "/skills";
        const baseline = await trackedTree(freeze, prefix);
        const expected = { ...baseline.files };
        if (id === "maestro") expected[CONFIG.guide.relative] = afterGuide;
        assert.deepEqual(bundle[id], expected, "Unexpected bundle delta: " + id);
        const currentPrefix = id === "backend" ? CONFIG.to : prefix;
        const current = await trackedTree(expectedCommit, currentPrefix);
        assert.deepEqual(current.files, expected);
        const baselineRows = baseline.rows.map(item => id === "maestro" && item.relative === CONFIG.guide.relative ? { ...item, blob: CONFIG.guide.after.blob } : item);
        assert.deepEqual(current.rows, baselineRows);
        trees[id] = metadata(bundle[id]);
        observations.push({ id, baselineRoot: prefix, currentRoot: currentPrefix, files: trees[id].files, baselineDigest: metadata(baseline.files).digest, currentDigest: trees[id].digest, changedFiles: id === "maestro" ? [CONFIG.guide.relative] : [] });
      }
      expectedTrees = trees;
      return { virtualSha256: sha(virtual["orchestra-seat-skills.gen.ts"]), virtualBytes: Buffer.byteLength(virtual["orchestra-seat-skills.gen.ts"]), trees: observations, soleChangedPayload: "maestro/" + CONFIG.guide.relative, guide: CONFIG.guide, backendUnchanged: true, aggregateBundleByteIdentical: false };
    });
    await phase("inventory-and-source-grants", async () => {
      const { skillInventory } = await get("packages/script/src/skill-inventory.ts");
      const inventory = await skillInventory(root);
      const row = inventory.sources.find(item => item.id === "specialist-backend");
      assert(row); assert.equal(row.owner, "backend"); assert.equal(row.lifecycle, "shipped-seat"); assert.equal(row.path, CONFIG.to);
      const expected = CONFIG.files.filter(item => item.relative.endsWith("/SKILL.md")).map(item => CONFIG.to + "/" + item.relative).sort();
      assert.deepEqual(row.files.sort(), expected); assert.equal(row.files.length, 60);
      const priorRegistry = JSON.parse((await git(["show", freeze + ":script/skill-source-registry.json"], { log: false })).toString());
      const actualRegistry = JSON.parse(await fs.readFile(path.join(root, "script/skill-source-registry.json"), "utf8"));
      const restoredRegistry = structuredClone(actualRegistry);
      const backendRow = restoredRegistry.sources.find(item => item.id === "specialist-backend");
      assert.equal(backendRow.path, CONFIG.to); backendRow.path = CONFIG.from;
      assert.deepEqual(restoredRegistry, priorRegistry);
      const sourceRoot = path.join(root, CONFIG.to);
      assert.equal(SeatSkillRoot.roots.backend, sourceRoot); assert.equal(backendSkills.root, sourceRoot); assert.deepEqual(backendSkills.names, names);
      const expectedSkills = Object.fromEntries([["*", "deny"], ...names.flatMap(name => [[name, "allow"], [name + "-*", "allow"]])]);
      assert.deepEqual(nativeProfiles.backend.skill, expectedSkills);
      assert.deepEqual(nativeProfiles.backend.external_directory, { "*": "deny", [path.join(sourceRoot, "*")]: "allow", [path.join(SeatSkillRoot.shared, "*")]: "allow" });
      profile = normalProfile(nativeProfiles.backend);
      return { inventory: { id: row.id, owner: row.owner, lifecycle: row.lifecycle, path: row.path, files: row.files }, sourceRoot, sharedRoot: SeatSkillRoot.shared, names, skillGrants: expectedSkills, normalisedProfile: profile };
    });
    await phase("cli-installed-materialization", async () => {
      const { PackagedSkills } = await import(pathToFileURL(packagedModule).href);
      const cache = path.join(work, "packaged-cache");
      const input = { cache, version: "b8-proof-" + expectedCommit.slice(0, 12), trees: cliTrees };
      const roots = await PackagedSkills.materialize(input);
      const backendRoot = roots.find(file => path.basename(file) === "backend");
      assert(backendRoot && below(cache, backendRoot));
      const actual = await inspect(backendRoot);
      assert.deepEqual(actual.files, backend);
      assert.equal(actual.metadata.digest, CONFIG.backendDigest);
      const ino = String((await fs.stat(backendRoot)).ino);
      assert.deepEqual(await PackagedSkills.materialize(input), roots);
      assert.equal(String((await fs.stat(backendRoot)).ino), ino);
      return { kind: "real-PackagedSkills-materialize-API", backendRoot, files: actual.metadata.files, digest: actual.metadata.digest, combinedCliDigest: PackagedSkills.digest(cliTrees), reusedInode: true, fullInstalledProductGate: false };
    });
    let buildPath, childInput;
    await phase("embedded-build", async () => {
      assert.equal(process.env.ORCHESTRA_PLAYBOOKS_DIR, undefined, "Unexpected inherited playbook root override");
      const cache = await fs.realpath(Global.Path.cache);
      assert(!below(root, cache) && cache !== root);
      version = "b8-proof-" + expectedCommit.slice(0, 12) + "-" + process.env.GITHUB_RUN_ID + "-" + process.env.GITHUB_RUN_ATTEMPT;
      for (const id of Object.keys(expectedTrees).sort()) {
        const parent = path.join(cache, id + "-skills");
        const parentExists = await exists(parent);
        if (parentExists) { const info = await fs.lstat(parent); assert(info.isDirectory() && !info.isSymbolicLink()); }
        cacheParents.push({ parent, existed: parentExists, entries: parentExists ? (await fs.readdir(parent)).sort() : [] });
        const target = path.join(parent, version + "-" + expectedTrees[id].digest.slice(0, 12));
        assert.equal(await exists(target), false, "Witness namespace must be fresh");
        targets.push(target);
      }
      let entry = EMBEDDED;
      for (const [token, file] of Object.entries({ "__ROOT_MODULE__": rootModule, "__ROSTER_MODULE__": rosterModule, "__SEATS_MODULE__": seatsModule, "__GLOBAL_MODULE__": globalModule })) {
        assert.equal(entry.split(token).length - 1, 1);
        entry = entry.replace(token, JSON.stringify(file));
      }
      const entryFile = path.join(work, "embedded-entry.ts"), builderFile = path.join(work, "build.mjs"), buildRequest = path.join(work, "build-request.json");
      await fs.writeFile(entryFile, entry, { flag: "wx" }); await fs.writeFile(builderFile, BUILDER, { flag: "wx" });
      const request = { bun: CONFIG.bun, entry: entryFile, outdir: path.join(work, "built"), virtualFile, virtualSha256: sha(await fs.readFile(virtualFile)), version };
      await fs.writeFile(buildRequest, JSON.stringify(request), { flag: "wx" });
      const output = await run([process.execPath, builderFile, buildRequest]);
      const rows = output.toString().split("\n").filter(line => line.startsWith("B8_BUILD_RESULT="));
      assert.equal(rows.length, 1);
      const built = JSON.parse(rows[0].slice("B8_BUILD_RESULT=".length));
      buildPath = path.join(request.outdir, "embedded-skills.mjs"); assert.equal(built.path, buildPath);
      const bytes = await fs.readFile(buildPath); assert.equal(bytes.length, built.bytes);
      childInput = path.join(work, "embedded-request.json");
      await fs.writeFile(childInput, JSON.stringify({ bun: CONFIG.bun, repository: CONFIG.repository, expectedCommit, expectedTree, cache, version, names, profile, trees: expectedTrees }), { flag: "wx" });
      return { entrySha256: sha(entry), builderSha256: sha(BUILDER), virtualSha256: request.virtualSha256, outputSha256: sha(bytes), outputBytes: bytes.length, version, versionRole: "explicit isolated qualification fixture, not a release version", runtime: "bun", compileMode: "ORCHESTRA_SEAT_SKILLS_EMBEDDED", buildUsesCanonicalVirtualFiles: true, fullInstalledProductGate: false };
    });
    const invoke = async () => {
      const output = await run([process.execPath, buildPath, childInput]);
      const lines = output.toString().split("\n").filter(line => line.startsWith("B8_EMBEDDED_RESULT="));
      assert.equal(lines.length, 1, "Exactly one child completion receipt required");
      const result = JSON.parse(lines[0].slice("B8_EMBEDDED_RESULT=".length));
      assert.equal(result.expectedCommit, expectedCommit); assert.equal(result.expectedTree, expectedTree); assert.equal(result.version, version);
      assert.equal(result.backend.digest, CONFIG.backendDigest); assert.equal(result.backend.files, 61);
      assert.deepEqual(result.grants.normalised, profile);
      return result;
    };
    let first;
    await phase("embedded-installed-tree-and-grants", async () => {
      first = await invoke();
      const reused = await invoke();
      assert.deepEqual(reused, first, "A verified extraction must be reused without inode replacement");
      return { first, reuse: reused, exactReuse: true, noWholeProductInstallClaim: true };
    });
    await phase("embedded-real-payload-recovery", async () => {
      const extracted = first.backend.root;
      assert(targets.includes(extracted));
      const companion = path.join(extracted, "backend-implement/references/continuity.md");
      const missing = path.join(extracted, "backend-implement/SKILL.md");
      const extra = path.join(extracted, "backend-implement/references/b8-extra.txt");
      await fs.writeFile(companion, "B8 corruption fixture\n");
      await fs.unlink(missing);
      await fs.writeFile(extra, "B8 extra fixture\n", { flag: "wx" });
      assert.equal(sha(await fs.readFile(companion)), sha("B8 corruption fixture\n"));
      assert.equal(await exists(missing), false); assert.equal(await exists(extra), true);
      const repaired = await invoke();
      const physical = await inspect(extracted);
      assert.deepEqual(physical.files, backend); assert.equal(physical.metadata.digest, CONFIG.backendDigest);
      assert.equal(await exists(extra), false);
      for (const id of Object.keys(first.roots).filter(id => id !== "backend")) assert.deepEqual(repaired.roots[id], first.roots[id], "Recovery changed an unrelated tree");
      return { changesApplied: ["changed continuity body", "missing root SKILL.md", "extra companion"], backendRoot: extracted, originalDigestRestored: physical.metadata.digest, all61BytesRestored: true, grantsRevalidatedInFreshProcess: true, unrelatedInstalledTreesUnchanged: true, repaired };
    });
    receipt.status = "PASS";
  } catch (error) {
    failure = error;
    receipt.status = "FAIL";
    receipt.firstFailure = { case: active, name: error.name || "Error", message: redact(error.message || error), stack: redact(error.stack || error) };
  } finally {
    const cleanupErrors = [];
    try {
      for (const target of targets) {
        const parent = cacheParents.find(item => path.dirname(target) === item.parent);
        assert(parent && !parent.entries.includes(path.basename(target)), "Cleanup may only remove proof-owned namespace");
        await fs.rm(target, { recursive: true, force: true });
        for (const suffix of [".lock"]) {
          const residue = target + suffix;
          if (await exists(residue)) throw new Error("B8 extraction left a publication lock: " + residue);
        }
      }
      for (const item of cacheParents) {
        if (!(await exists(item.parent))) { assert.equal(item.existed, false); continue; }
        assert.deepEqual((await fs.readdir(item.parent)).sort(), item.entries, "Unexpected sibling cache changes");
        if (!item.existed) await fs.rmdir(item.parent);
      }
      receipt.cleanup = { status: "PASS", ownedNamespaces: targets, preexistingSiblingsPreserved: true };
    } catch (error) { cleanupErrors.push(redact(error.stack || error)); receipt.cleanup = { status: "FAIL", errors: cleanupErrors }; }
    try {
      if (before) {
        const after = await snapshot();
        assert.deepEqual(after, before, "Repository HEAD/tree/refs/index/status changed");
        await pinCheck();
        const physical = await inspect(path.join(root, CONFIG.to));
        assert.equal(physical.metadata.digest, CONFIG.backendDigest);
        receipt.sourceUnchanged = { status: "PASS", snapshot: after, pins: CONFIG.pins.length, backendDigest: physical.metadata.digest };
      }
    } catch (error) { cleanupErrors.push(redact(error.stack || error)); receipt.sourceUnchanged = { status: "FAIL", error: redact(error.stack || error) }; }
    if (cleanupErrors.length) {
      receipt.status = "FAIL";
      if (!failure) {
        failure = new Error("B8 finalization failed");
        receipt.firstFailure = { case: "finalization", message: cleanupErrors[0] };
      }
    }
    receipt.completedAt = new Date().toISOString();
    await fs.writeFile(receiptFile, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
  }
  if (failure) throw new Error("B8 failed; preserved first failure in " + receiptFile, { cause: failure });
  return receipt;
}
