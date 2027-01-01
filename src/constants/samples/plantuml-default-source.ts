import type { AppLocale } from "@/constants/i18n";

/**
 * Диаграмма, с которой открывается пустой редактор. Лежит отдельно от
 * каталога примеров: каталог весит сотни килобайт и грузится позже.
 */
export const DEFAULT_SOURCE_RU = `@startuml
' Движок раскладки Smetana (по умолчанию в Code2Graph)
!pragma layout smetana

title Пример диаграммы классов

' Стилизация элементов по стереотипу <<interface>>
skinparam class {
  BackgroundColor<<interface>> #E8F5E9
  BorderColor<<interface>> #2E7D32
}

' Класс с публичными полями (+) и методами
class User {
  +name: string
  +email: string
  +login()
}

' Интерфейс — контракт без реализации
interface Authenticatable {
  +authenticate(): boolean
}

class Order {
  +total: number
  +items: List<Item>
}

' Реализация интерфейса (..|>) и ассоциация с кратностью
User ..|> Authenticatable
User "1" --> "*" Order : создаёт
@enduml`;

export const DEFAULT_SOURCE_EN = `@startuml
' Smetana layout engine (default in Code2Graph)
!pragma layout smetana

title Class diagram example

' Style elements by <<interface>> stereotype
skinparam class {
  BackgroundColor<<interface>> #E8F5E9
  BorderColor<<interface>> #2E7D32
}

' Class with public fields (+) and methods
class User {
  +name: string
  +email: string
  +login()
}

' Interface — contract without implementation
interface Authenticatable {
  +authenticate(): boolean
}

class Order {
  +total: number
  +items: List<Item>
}

' Interface realization (..|>) and association with multiplicity
User ..|> Authenticatable
User "1" --> "*" Order : creates
@enduml`;

export const PLANTUML_DEFAULT_SOURCE_EXTRA: Record<Exclude<AppLocale, "ru" | "en">, string> = {
  es: `@startuml
' Motor de layout Smetana (predeterminado en Code2Graph)
!pragma layout smetana

title Ejemplo de diagrama de clases

' Estilizar elementos según el estereotipo <<interface>>
skinparam class {
  BackgroundColor<<interface>> #E8F5E9
  BorderColor<<interface>> #2E7D32
}

' Clase con campos públicos (+) y métodos
class User {
  +name: string
  +email: string
  +login()
}

' Interfaz — contrato sin implementación
interface Authenticatable {
  +authenticate(): boolean
}

class Order {
  +total: number
  +items: List<Item>
}

' Realización de interfaz (..|>) y asociación con multiplicidad
User ..|> Authenticatable
User "1" --> "*" Order : crea
@enduml`,
  zh: `@startuml
' Smetana 布局引擎（Code2Graph 中的默认引擎）
!pragma layout smetana

title 类图示例

' 按 <<interface>> 构造型设置元素样式
skinparam class {
  BackgroundColor<<interface>> #E8F5E9
  BorderColor<<interface>> #2E7D32
}

' 带有公共字段 (+) 和方法的类
class User {
  +name: string
  +email: string
  +login()
}

' 接口 — 没有实现的契约
interface Authenticatable {
  +authenticate(): boolean
}

class Order {
  +total: number
  +items: List<Item>
}

' 接口实现 (..|>) 以及带多重性的关联
User ..|> Authenticatable
User "1" --> "*" Order : 创建
@enduml`,
  ja: `@startuml
' Smetana レイアウトエンジン（Code2Graph の既定）
!pragma layout smetana

title クラス図の例

' <<interface>> ステレオタイプで要素のスタイルを設定
skinparam class {
  BackgroundColor<<interface>> #E8F5E9
  BorderColor<<interface>> #2E7D32
}

' 公開フィールド (+) とメソッドを持つクラス
class User {
  +name: string
  +email: string
  +login()
}

' インターフェイス — 実装のない契約
interface Authenticatable {
  +authenticate(): boolean
}

class Order {
  +total: number
  +items: List<Item>
}

' インターフェイス実現 (..|>) と多重度付き関連
User ..|> Authenticatable
User "1" --> "*" Order : 作成する
@enduml`,
  hi: `@startuml
' Smetana लेआउट इंजन (Code2Graph में डिफ़ॉल्ट)
!pragma layout smetana

title वर्ग आरेख का उदाहरण

' <<interface>> स्टीरियोटाइप के अनुसार तत्वों की शैली
skinparam class {
  BackgroundColor<<interface>> #E8F5E9
  BorderColor<<interface>> #2E7D32
}

' सार्वजनिक फ़ील्ड (+) और मेथड वाला वर्ग
class User {
  +name: string
  +email: string
  +login()
}

' इंटरफ़ेस — बिना क्रियान्वयन का अनुबंध
interface Authenticatable {
  +authenticate(): boolean
}

class Order {
  +total: number
  +items: List<Item>
}

' इंटरफ़ेस प्राप्ति (..|>) और बहुलता वाली साहचर्य
User ..|> Authenticatable
User "1" --> "*" Order : बनाता है
@enduml`,
  pt: `@startuml
' Motor de layout Smetana (padrão no Code2Graph)
!pragma layout smetana

title Exemplo de diagrama de classes

' Estilizar elementos pelo estereótipo <<interface>>
skinparam class {
  BackgroundColor<<interface>> #E8F5E9
  BorderColor<<interface>> #2E7D32
}

' Classe com campos públicos (+) e métodos
class User {
  +name: string
  +email: string
  +login()
}

' Interface — contrato sem implementação
interface Authenticatable {
  +authenticate(): boolean
}

class Order {
  +total: number
  +items: List<Item>
}

' Realização de interface (..|>) e associação com multiplicidade
User ..|> Authenticatable
User "1" --> "*" Order : cria
@enduml`,
  de: `@startuml
' Smetana-Layout-Engine (Standard in Code2Graph)
!pragma layout smetana

title Beispiel eines Klassendiagramms

' Elemente nach dem Stereotyp <<interface>> gestalten
skinparam class {
  BackgroundColor<<interface>> #E8F5E9
  BorderColor<<interface>> #2E7D32
}

' Klasse mit öffentlichen Feldern (+) und Methoden
class User {
  +name: string
  +email: string
  +login()
}

' Schnittstelle — Vertrag ohne Implementierung
interface Authenticatable {
  +authenticate(): boolean
}

class Order {
  +total: number
  +items: List<Item>
}

' Schnittstellenrealisierung (..|>) und Assoziation mit Multiplizität
User ..|> Authenticatable
User "1" --> "*" Order : erstellt
@enduml`,
  ar: `@startuml
' محرك التخطيط Smetana (الافتراضي في Code2Graph)
!pragma layout smetana

title مثال على مخطط أصناف

' تنسيق العناصر حسب الصورة النمطية <<interface>>
skinparam class {
  BackgroundColor<<interface>> #E8F5E9
  BorderColor<<interface>> #2E7D32
}

' صنف بحقول عامة (+) وطرق
class User {
  +name: string
  +email: string
  +login()
}

' واجهة — عقد بلا تنفيذ
interface Authenticatable {
  +authenticate(): boolean
}

class Order {
  +total: number
  +items: List<Item>
}

' تحقيق الواجهة (..|>) وارتباط مع التعدد
User ..|> Authenticatable
User "1" --> "*" Order : ينشئ
@enduml`,
};

const DEFAULT_SOURCE_BY_LOCALE: Record<AppLocale, string> = {
  ru: DEFAULT_SOURCE_RU,
  en: DEFAULT_SOURCE_EN,
  ...PLANTUML_DEFAULT_SOURCE_EXTRA,
};

export function getPlantUmlDefaultSource(locale: AppLocale): string {
  return DEFAULT_SOURCE_BY_LOCALE[locale];
}

export function isPlantUmlDefaultSource(source: string): boolean {
  return Object.values(DEFAULT_SOURCE_BY_LOCALE).includes(source);
}
