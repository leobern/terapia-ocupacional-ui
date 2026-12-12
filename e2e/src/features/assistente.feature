# language: pt

Funcionalidade: Ditar o cadastro do paciente
  Como profissional de saúde
  Quero dizer os dados do paciente em linguagem natural
  Para os campos aparecerem preenchidos e eu só conferir e salvar

  Cenário: Os campos ditos aparecem preenchidos e marcados, sem salvar nada
    Dado que estou com o cadastro de paciente aberto
    E que a IA entende o nome "Maria da Silva", o nascimento "1958-03-03" e o leito "14"
    Quando eu envio a mensagem "Maria da Silva, nascida em 3 de março de 1958, leito 14"
    Então o campo "Nome completo" mostra "Maria da Silva"
    E o campo "Data de nascimento" mostra "03/03/1958"
    E o campo "Leito" mostra "14"
    E vejo 3 campos marcados como preenchidos pela IA
    E nenhum paciente foi salvo

  Cenário: Um valor já digitado só troca se eu aceitar
    Dado que estou com o cadastro de paciente aberto
    E que a IA entende o nome "Maria da Silva", o nascimento "1958-03-03" e o leito "14"
    E que eu digitei "7" no campo "Leito"
    Quando eu envio a mensagem "leito 14"
    Então o campo "Leito" mostra "7"
    Quando eu aceito o valor da IA
    Então o campo "Leito" mostra "14"

  Cenário: Com a IA fora do ar o formulário fica como estava
    Dado que estou com o cadastro de paciente aberto
    E que a IA está fora do ar
    E que eu digitei "Ana" no campo "Nome completo"
    Quando eu envio a mensagem "leito 14"
    Então vejo o aviso de que a IA não conseguiu preencher
    E o campo "Nome completo" mostra "Ana"

  Cenário: Pedir o cadastro pelo chat abre a tela preenchida, sem salvar
    Dado que estou na lista de pacientes
    E que a IA responde ao chat com o nome "João" e o leito "3"
    Quando eu peço no chat "cadastrar o paciente João, leito 3"
    Então o campo "Nome completo" mostra "João"
    E o campo "Leito" mostra "3"
    E a IA recebeu o texto "cadastrar o paciente João, leito 3"
    E nenhum paciente foi salvo
