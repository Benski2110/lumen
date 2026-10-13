# Parse report, catalog 2025-2026

473 courses. Generated; review before relying on it.

## Ambiguous wording (a reading was chosen)

- **BAI3303**: `Prerequisite: BAI 3301 & SCM 3301 or BAI 3302`  
  "BAI 3301 & SCM 3301 or BAI 3302" read as (BAI3301 ALL (SCM3301 ANY BAI3302))
- **BAI3304**: `Prerequisite: BAI 3301 & SCM 3301 or BAI 3302`  
  "BAI 3301 & SCM 3301 or BAI 3302" read as (BAI3301 ALL (SCM3301 ANY BAI3302))
- **BAI3305**: `Prerequisite: BAI 3301 & SCM 3301 or BAI 3302`  
  "BAI 3301 & SCM 3301 or BAI 3302" read as (BAI3301 ALL (SCM3301 ANY BAI3302))
- **BAI3399**: `Prerequisite: BAI 3301 & SCM 3301 or BAI 3302`  
  "BAI 3301 & SCM 3301 or BAI 3302" read as (BAI3301 ALL (SCM3301 ANY BAI3302))
- **CSC3308**: `Prerequisite: CSC 1402 or CSC 1401 (or BAI 3301) and EGR 3393 (or GBU 2301)`  
  "CSC 1402 or CSC 1401 (or BAI 3301) and EGR 3393 (or GBU 2301)" read as ((CSC1402 ANY CSC1401 ANY BAI3301) ALL (EGR3393 ANY GBU2301))
- **CSC3326**: `Prerequisite: CSC 2306 or CSC 3308 or BAI 3301 (for BA majors) and Junior classification`  
  "CSC 2306 or CSC 3308 or BAI 3301 (for BA majors) and Junior classification" read as ((CSC2306 ANY CSC3308 ANY BAI3301) ALL junior classification)
- **CSC4307**: `Prerequisite: CSC 3324 or CSC 3373, and Junior classification`  
  "CSC 3324 or CSC 3373, and Junior classification" read as ((CSC3324 ANY CSC3373) ALL junior classification)
- **FIN3301**: `Prerequisite: ACC 2302, ECO 2302; or ACC 2301, EGR 2302 (SSE); or ACC 2301, ECO 2302 (SSAH)`  
  school-specific alternatives, any one accepted: ACC 2302, ECO 2302; or ACC 2301, EGR 2302 (SSE); or ACC 2301, ECO 2302 (SSAH)
- **MGT3301**: `Prerequisite: ACC 2302, ECO 2302; or ACC 2301, EGR 2302 (SSE); or ACC 2301, ECO 2302 (SSAH)`  
  school-specific alternatives, any one accepted: ACC 2302, ECO 2302; or ACC 2301, EGR 2302 (SSE); or ACC 2301, ECO 2302 (SSAH)
- **MGT3306**: `Prerequisite: MGT 3301, COM 1301, preferably either SOC 1301 or PSY 1301`  
  "MGT 3301, COM 1301, preferably either SOC 1301 or PSY 1301" read as (MGT3301 ALL COM1301 ALL (SOC1301 ANY PSY1301))
- **MGT4303**: `Prerequisite: MGT 3301, either GBU 3311 (SBA) or EGR 3393 (SSE)`  
  school-specific alternatives, any one accepted: MGT 3301, either GBU 3311 (SBA) or EGR 3393 (SSE)
- **MGT4303**: `Prerequisite: MGT 3301, either GBU 3311 (SBA) or EGR 3393 (SSE)`  
  "MGT 3301, either GBU 3311 (SBA) or EGR 3393 (SSE)" read as (MGT3301 ALL (GBU3311 ANY EGR3393))
- **MKT3301**: `Prerequisite: ACC 2302, ECO 2302; or ACC 2301, EGR 2302 (SSE); or ACC 2301, ECO 2302 (SSAH)`  
  school-specific alternatives, any one accepted: ACC 2302, ECO 2302; or ACC 2301, EGR 2302 (SSE); or ACC 2301, ECO 2302 (SSAH)
- **MKT4304**: `Prerequisite: MKT 3301, Junior classification, and one of the following: GBU 3311, SSC 2301, or EGR 3393`  
  "MKT 3301, Junior classification, and one of the following: GBU 3311, SSC 2301, or EGR 3393" read as (MKT3301 ALL junior classification ALL GBU3311 ALL (SSC2301 ANY EGR3393))
- **MKT4305**: `Prerequisite: MGT 3301, Junior classification, and one of the following: MKT 3302 or MKT 3303`  
  "MGT 3301, Junior classification, and one of the following: MKT 3302 or MKT 3303" read as (MGT3301 ALL junior classification ALL (MKT3302 ANY MKT3303))
- **SSC2302**: `Prerequisite: FAS 1220 & GEO 1301, or PSY 1301, or SOC 1301, or SSC 1310`  
  "FAS 1220 & GEO 1301, or PSY 1301, or SOC 1301, or SSC 1310" read as (FAS1220 ALL (GEO1301 ANY PSY1301 ANY SOC1301 ANY SSC1310))
- **STA2301**: `Prerequisite: CSC 1300, MTH 1388 or MTH 1305`  
  "CSC 1300, MTH 1388 or MTH 1305" read as (CSC1300 ALL (MTH1388 ANY MTH1305))
- **URP3377**: `Prerequisite: Junior standing. Prerequisite: Junior classification. Course offered occasionally.`  
  several prerequisite lines, all required: Junior standing. | Junior classification. Course offered occasionally.

## Wording that was not understood (check by hand)

- **CSC3326**: `Prerequisite: CSC 2306 or CSC 3308 or BAI 3301 (for BA majors) and Junior classification`  
  not understood: ['for BA majors']
- **ECO3302**: `Prerequisite: ECO 2302, ECO 2310 for International Studies Major`  
  not understood: ['for International Studies Major']
- **EGR3336**: `Prerequisite: EGR 2301, Recommended: EGR 2210`  
  not understood: ['Recommended']
- **ENG1301**: `Prerequisite: Student should pass all Language Center modules possible Corequisite: FAS1220`  
  not understood: ['Student should pass all Language Center modules possible']
- **GBU3203**: `Prerequisite: Junior classification. This course cannot be taken in exchange or study abroad.`  
  not understood: ['This course cannot be taken in exchange', 'study abroad']
- **GBU3302**: `Prerequisite: Junior classification. This course cannot be taken in exchange or study abroad.`  
  not understood: ['This course cannot be taken in exchange', 'study abroad']
- **HRD3401**: `Prerequisite: HRD 2300 or special permission SBA students may take HRD 2300 as Corequisite`  
  not understood: ['special permission SBA students may take', 'as Corequisite']
- **INT4001**: `Prerequisite: GBU 3203, ENG 2302, ACC 3201, completion of all French language requirements; must be completed during the summer semester prior to the student’s graduation semester in fall, spring, or summer.`  
  not understood: ['completion of all French language requirements', "must be completed during the summer semester prior to the student's graduation semester in fall", 'spring', 'summer']
- **INT4302**: `Prerequisite: INT 4012, completion of all French language requirements; Students should complete their French requirement before being eligible for Internship (unless documenting that they are doing an internship in a non-French speaking country). The internship must be done in the summer semester prior to the student’s graduation semester in fall or spring.`  
  not understood: ['completion of all French language requirements', 'Students should complete their French requirement before being eligible for Internship', 'unless documenting that they are doing an internship in a non-French speaking country', "The internship must be done in the summer semester prior to the student's graduation semester in fall", 'spring']
- **MGT3306**: `Prerequisite: MGT 3301, COM 1301, preferably either SOC 1301 or PSY 1301`  
  not understood: ['preferably either']
- **MGT4301**: `Prerequisite: INT 4301, MGT 4301 must be taken during the last regular semester and cannot be taken in exchange or study abroad.`  
  not understood: ['must be taken during the last regular semester', 'cannot be taken in exchange', 'study abroad']
- **MGT4303**: `Prerequisite: MGT 3301, either GBU 3311 (SBA) or EGR 3393 (SSE)`  
  not understood: ['either']
- **MKT4304**: `Prerequisite: MKT 3301, Junior classification, and one of the following: GBU 3311, SSC 2301, or EGR 3393`  
  not understood: ['one of the following']
- **MKT4305**: `Prerequisite: MGT 3301, Junior classification, and one of the following: MKT 3302 or MKT 3303`  
  not understood: ['one of the following']
- **SSC2315**: `Prerequisite: ENG 1301 and GenEd Social Science Course`  
  not understood: ['GenEd Social Science Course']
- **URP3377**: `Prerequisite: Junior standing. Prerequisite: Junior classification. Course offered occasionally.`  
  not understood: ['Course offered occasionally']

## References to courses the catalog does not describe (dropped)

- **ACC2301**: MTH1305
- **AER3302**: EGR3301
- **ARB2306**: ARA3311
- **COM3402**: COM2304
- **ECO2301**: MTH1305
- **ECO2315**: STA2401
- **FRE1302**: FRN1301
- **FRE2301**: FRN1302
- **GBU2301**: MTH1305
- **HRD4303**: HRD3304
- **HRD4304**: HRD3304
- **INT4302**: INT4012
- **MGT4301**: MGT4301
- **MKT4304**: SSC2301
- **PSC3310**: PCS2301
- **STA2301**: MTH1305, MTH1388

## Approvals and equivalents left out (cannot be checked)

- **ARB2306**: or equivalent level of advanced Arabic
- **CHE1401**: One year of secondary/high school chemistry
- **COM4401**: Instructor's approval
- **CSC2199**: SSE Approval
- **CSC4199**: SSE Approval
- **EGR2199**: SSE Approval
- **EGR3355**: Instructor's approval
- **EGR4199**: SSE Approval
- **EGR4300**: or equivalent
- **FRE1301**: Registration by placement test only
- **FRE1302**: Instructor's consent
- **FRE2301**: placement test results
- **FRN1305**: Registration by placement test only
- **FRN1308**: placement test results
- **FRN2310**: placement test results
- **FRN3310**: placement test results
- **RES4324**: SSE Approval; freshman classification
- **SCI2199**: SSE Approval
- **SCI4199**: SSE Approval
- **SPN1302**: Instructor's consent
- **SPN2303**: Instructor's consent
- **SPN2310**: Registration by placement test only
- **TMZ1302**: instructor's consent

## Left out: no fixed credit value

INT4012, MTH2199, MTH3199, MTH4199
