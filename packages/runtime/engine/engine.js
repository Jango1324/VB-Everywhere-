export class Engine{
    // ast is parsed JSON file
    constructor(ast){
        this.ast = ast;
        this.pageData = {};
        this.required = 0;
        if(ast.version !== "v0.0.0"){
            throw new Error("Version not recognized");
        }

        this.setPage(this.ast.start);
    }
    initPage(page){
        if(this.pageData[page] !== undefined){
            throw new Error("Cannot init non-existant page");
        }
        let elements = this.ast.pages[page].elements;
        this.pageData[page] = {};
        this.pageData[page].data = {};
        this.required = 0;
        for(let e of elements){
            let id = e.id;
            let editable = true;
            switch(e.type){
                case "textinput":{
                    this.pageData[page].data[id] = {v:"",t:"ti",d:1,r:e.required};
                };break;
                case "numberinput":{
                    this.pageData[page].data[id] = {v:0,t:"ni",d:1,r:e.required};
                };break;
                case "button":{
                    this.pageData[page].data[id] = {v:false,t:"b",d:1,r:e.required};
                };break;
                case "list":{
                    this.pageData[page].data[id] = {v:"",t:"l",d:1,r:e.required};
                };break;
                default:{
                    editable = false;
                }break;
            }
            if(editable && e.required){
                ++this.required;
            }
        }
    }
    getPage(){
        return this.pagePTR;
    }
    setPage(page){
        if(this.required > 0){
            throw new Error("Not all required fields filled");
        }
        try{
            this.initPage(page);
            this.page = page;
            this.pagePTR = this.ast.pages[this.page];
        }catch(e){
            throw new Error("Failed to set page: " + e.message);
        }
    }
    handleEvent(e){
        let id = e.id;
        if(e.type === "submit"){
            this.setPage(e.next);
            return;
        }
        let val = e.value;
        let data = this.pageData[this.page].data[id];
        if(data === undefined){
            throw new Error("Cannot handle invalid data");
        }
        switch(data.t){
            case "ti":{
                if(typeof(val) === "string"){
                    data.v = val;
                }else{
                    throw new Error("Can't update string with non-string");
                }
            }break;
            case "ni":{
                if(typeof(val) === "number"){
                    data.v = val;
                }else{
                    throw new Error("Can't update number with non-number");
                }
            }break;
            case "b":{
                if(typeof(val) === "boolean"){
                    data.v = val;
                }else{
                    throw new Error("Can't update boolean with non-boolean");
                }
            }break;
            case "l":{
                // @TODO: Check if string is in list
                if(typeof(val) === "string"){
                    data.v = val;
                }else{
                    throw new Error("Can't update list with non-string");
                }
            }break;
        }
        
        if(data.r === 1){
            data.r = 0;
            --this.required;
        }
        data.d = 0;
    }
}