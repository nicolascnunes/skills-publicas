---
name: modelo-voz-orca
description: Instala o modelo de ditado Parakeet TDT v3 (GGUF, 705 MB) no Orca sem acesso ao Hugging Face, juntando as partes de 48 MiB guardadas neste repositório e conferindo o SHA-256. Use quando o usuário pedir para "instalar o modelo de voz do Orca", "juntar as partes do modelo", "ditado no Orca sem download" ou "modelo-voz-orca". Não use para outros modelos nem para configurar microfone.
---

# modelo-voz-orca

Quem baixa, junta, confere e instala é o script `instalar.ps1`, nunca você. Não junte as partes à
mão nem pule a conferência de hash: o Orca aceita qualquer arquivo com o tamanho certo, então um
arquivo corrompido só apareceria como ditado quebrado.

## O que é instalado

| Campo | Valor |
| --- | --- |
| Modelo no Orca | `Parakeet TDT v3` (id `parakeet-tdt-0.6b-v3-int8`, o recomendado pelo Orca) |
| Arquivo | `parakeet-tdt-0.6b-v3-Q8_0.gguf` |
| Tamanho | 739508576 bytes |
| SHA-256 | `5859f77944efcd8eafa23a6350731960b2b55b2203df51f319665c807d802cc7` |
| Partes | `partes/parakeet-tdt-0.6b-v3-Q8_0.gguf.part01` a `.part15`, listadas em `partes/manifesto.txt` |
| Destino | `%APPDATA%\orca\speech-models\parakeet-tdt-0.6b-v3-int8\` |

Nome, tamanho e hash são os do catálogo do Orca 1.4.264. O Orca considera o modelo pronto quando o
arquivo está nessa pasta com o tamanho exato; ele não tenta baixar de novo.

## Passos

1. Baixe o script, byte a byte:
   `https://raw.githubusercontent.com/nicolascnunes/skills-publicas/main/modelo-voz-orca/instalar.ps1`
2. Rode, no PowerShell do Windows:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\instalar.ps1
   ```

   Ele baixa `partes/manifesto.txt` e as 15 partes de `raw.githubusercontent.com`, confere tamanho e
   SHA-256 de cada uma (até 3 tentativas por parte), junta, confere o arquivo final e só então grava
   na pasta do Orca.

   Se as partes já estiverem numa pasta local (zip ou clone do repositório), use
   `-Partes <pasta com as partes e o manifesto.txt>` e nada é baixado.

3. Leia o código de saída:

   | Código | Significado | O que fazer |
   | --- | --- | --- |
   | 0 | Instalado | Siga para o passo 4 |
   | 1 | Parte faltando ou corrompida | Rede bloqueou ou cortou a parte; rode de novo, ou baixe o zip do repositório e use `-Partes` |
   | 2 | Arquivo final com hash errado | Não instale nada; relate ao usuário |
   | 3 | Pasta do Orca com acento no caminho | Peça ao usuário para abrir Settings > Voice uma vez e informe a pasta que o Orca criou em `C:\ProgramData\Orca\speech-models\`; rode com `-DirModelos <essa pasta>` |

4. Diga ao usuário para abrir o Orca em Settings > Voice, ativar o ditado, escolher
   `Parakeet TDT v3` e o idioma `pt`. O modelo deve aparecer como pronto, sem botão de download. Se
   o Orca estiver aberto, pode ser preciso reiniciá-lo.

Se o Orca instalado for de outra versão e pedir download mesmo com o arquivo no lugar, o catálogo
dele mudou o nome ou o tamanho do arquivo: relate isso, não renomeie o arquivo.

## Origem e licença

Modelo NVIDIA Parakeet TDT 0.6B v3, licença CC-BY-4.0
(https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3). Conversão GGUF Q8_0 de
https://huggingface.co/handy-computer/parakeet-tdt-0.6b-v3-gguf, revisão
`85ac09ea12fc4b1112fa76810059364bc6adc9de`, a mesma que o Orca baixa. As partes são o arquivo
original cortado em pedaços de 48 MiB, sem alteração.
